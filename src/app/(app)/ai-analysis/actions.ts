"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { describeAiError } from "@/lib/ai/claude";
import { describeDbError, fail, notChanged, ok, type ActionResult } from "@/lib/actions/result";
import { authorize, f, isFailure, parseForm, type ActionContext } from "@/lib/actions/server";
import { loadStatementBase, loadStatementReview, type StoredAnalysis } from "@/lib/data/statement-review";
import { addMonths, endOfMonth } from "@/lib/finance/periods";
import { generateCommentary } from "@/lib/statements/commentary";
import { extractStatement } from "@/lib/statements/extract";
import { replayFixture } from "@/lib/statements/fixture-replay";
import { ACCEPTED_TYPES, fileExtension, MAX_STATEMENT_BYTES, sniffMatches } from "@/lib/statements/file-text";
import { normalizeLabel, prepareLines, renormalizeLine, type MappingRule } from "@/lib/statements/normalize";

const ASSET_CLASSES = ["multifamily", "retail", "office"] as const;
const TYPES = { monthly: 1, quarterly: 3, annual: 12 } as const;
const STALE_EXTRACTION_MS = 15 * 60 * 1000;

function hasPermission(ctx: ActionContext, p: string): boolean {
  return (ctx.session.active.permissions as string[]).includes(p);
}

function refresh(id?: string) {
  revalidatePath("/ai-analysis");
  if (id) revalidatePath(`/ai-analysis/${id}`);
}

function periodEndFor(start: string, type: keyof typeof TYPES): string {
  return endOfMonth(addMonths(start, TYPES[type] - 1));
}

// ---------------------------------------------------------------------------
// Upload
// ---------------------------------------------------------------------------

const uploadSchema = z.object({
  property_id: f.uuid("Property"),
  asset_class: z.enum(ASSET_CLASSES, { error: "Choose the asset class." }),
  statement_type: z.enum(["monthly", "quarterly", "annual"], { error: "Choose the statement type." }),
  period: f.month("First month of the reporting period"),
  basis: z.enum(["actual", "budget"], { error: "Choose actual or budget." }),
});

/**
 * Uploads go straight from the browser to Supabase Storage, so the file never
 * passes through this server. Hosting platforms cap request bodies (Vercel:
 * 4.5 MB), which would otherwise cap statement size. The flow:
 *
 *   1. prepareStatementUpload: checks the user, form and file name/size, and
 *      picks the storage path (inside the user's organization folder).
 *   2. The browser uploads the file to that path with the user's own session;
 *      storage policies allow it only with documents.write in that
 *      organization, and an object without a document row is visible only to
 *      the user who uploaded it.
 *   3. finalizeStatementUpload: reads the stored file back, checks size,
 *      contents and duplicates exactly as before, then registers it. A file
 *      that fails any check is removed.
 */
export type PrepareUploadResult = ActionResult & { upload?: { path: string; contentType: string } };

const TOO_LARGE = `The file is too large. The limit is ${MAX_STATEMENT_BYTES / 1024 / 1024} MB.`;
const STORAGE_PATH = /^[0-9a-f-]{36}\/statements\/[0-9a-f-]{36}\.(pdf|xlsx|xls|csv)$/;

async function uploadPreconditions(formData: FormData) {
  const ctx = await authorize("statements.write");
  if (isFailure(ctx)) return { error: ctx };
  if (!hasPermission(ctx, "documents.write")) return { error: fail(`Your role (${ctx.session.active.roleName}) cannot upload documents.`) };
  const parsed = parseForm(uploadSchema, formData);
  if ("ok" in parsed) return { error: fail(Object.values(parsed.fieldErrors ?? {}).join(" ") || "Check the form.", parsed.fieldErrors) };
  const fileName = String(formData.get("file_name") ?? "").trim();
  if (!fileName) return { error: fail("Choose a statement file.", { file: "Choose a PDF, Excel or CSV file." }) };
  const ext = fileExtension(fileName);
  const accepted = ACCEPTED_TYPES[ext];
  if (!accepted) return { error: fail("Unsupported file type.", { file: "Use a .pdf, .xlsx, .xls or .csv file." }) };
  const { data: property, error: propError } = await ctx.supabase
    .from("properties").select("id").eq("organization_id", ctx.orgId).eq("id", parsed.property_id).maybeSingle();
  if (propError || !property) return { error: fail("Choose a property from your organization.", { property_id: "Property not found." }) };
  return { ctx, parsed, fileName, ext, accepted };
}

export async function prepareStatementUpload(_prev: ActionResult, formData: FormData): Promise<PrepareUploadResult> {
  const pre = await uploadPreconditions(formData);
  if (pre.error) return pre.error;
  const size = Number(formData.get("file_size"));
  if (!Number.isFinite(size) || size <= 0) return fail("Choose a statement file.", { file: "The file is empty." });
  if (size > MAX_STATEMENT_BYTES) return fail(TOO_LARGE, { file: TOO_LARGE });
  return {
    ok: true, message: null, nonce: Date.now(),
    upload: { path: `${pre.ctx.orgId}/statements/${randomUUID()}.${pre.ext}`, contentType: pre.accepted.mime },
  };
}

export async function finalizeStatementUpload(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const pre = await uploadPreconditions(formData);
  if (pre.error) return pre.error;
  const { ctx, parsed, fileName, ext, accepted } = pre;
  const path = String(formData.get("storage_path") ?? "");
  if (!STORAGE_PATH.test(path) || !path.startsWith(`${ctx.orgId}/`) || !path.endsWith(`.${ext}`)) {
    return fail("The upload could not be matched to your organization. Upload the file again.");
  }
  const storage = ctx.supabase.storage.from("documents");
  const discard = async () => { await storage.remove([path]); };

  const { data: blob, error: dlError } = await storage.download(path);
  if (dlError || !blob) return fail("The uploaded file could not be found. Upload it again.");
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.length === 0) { await discard(); return fail("Choose a statement file.", { file: "The file is empty." }); }
  if (bytes.length > MAX_STATEMENT_BYTES) { await discard(); return fail(TOO_LARGE, { file: TOO_LARGE }); }
  if (!sniffMatches(ext, bytes)) { await discard(); return fail("The file's contents do not match its extension.", { file: `This does not look like a valid .${ext} file.` }); }

  const checksum = createHash("sha256").update(bytes).digest("hex");
  const { data: dup } = await ctx.supabase
    .from("documents").select("id, file_name, created_at, operating_statements(id, status)")
    .eq("organization_id", ctx.orgId).eq("document_type", "operating_statement").eq("checksum_sha256", checksum).maybeSingle();
  if (dup) {
    await discard();
    const st = (dup.operating_statements as Array<{ id: string; status: string }> | null)?.[0];
    return fail(`This exact file was already uploaded (${dup.file_name}, ${String(dup.created_at).slice(0, 10)})${st ? ` and its statement is ${st.status}` : ""}. Open the existing statement instead of uploading it again.`);
  }

  const safeName = fileName.replace(/[^\w.\- ()]+/g, "_").slice(0, 180);

  // The document row and statement row are written in one transaction. If
  // that fails, the uploader removes the stored file (they alone can reach a
  // file that has no document row).
  const { data: statementId, error: regError } = await ctx.supabase.rpc("register_uploaded_statement", {
    p_document: {
      organization_id: ctx.orgId, storage_bucket: "documents", storage_path: path, file_name: safeName, mime_type: accepted.mime,
      size_bytes: bytes.length, checksum_sha256: checksum, property_id: parsed.property_id,
    },
    p_statement: {
      organization_id: ctx.orgId, property_id: parsed.property_id, statement_type: parsed.statement_type,
      period_start: parsed.period, period_end: periodEndFor(parsed.period, parsed.statement_type),
      basis: parsed.basis, asset_class: parsed.asset_class,
    },
  });
  if (regError || !statementId) {
    await ctx.supabase.storage.from("documents").remove([path]);
    return fail(describeDbError(regError ?? { message: "no statement was created" }, "statement"));
  }
  refresh();
  redirect(`/ai-analysis/${String(statementId)}`);
}

// ---------------------------------------------------------------------------
// Extraction
// ---------------------------------------------------------------------------

const idSchema = z.object({ statement_id: f.uuid("Statement") });

export async function runExtraction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("statements.write");
  if (isFailure(ctx)) return ctx;
  const parsed = parseForm(idSchema, formData);
  if ("ok" in parsed) return parsed;
  const id = parsed.statement_id;
  const base = await loadStatementBase(id);
  if (!base) return fail("Statement not found.");
  const { header } = base;
  if (header.source !== "uploaded" || !header.document) return fail("Only uploaded statements with a stored file can be extracted.");
  if (header.status === "approved" || header.status === "discarded") return fail(`This statement is ${header.status}.`);
  if (header.status === "processing" && header.extractionStartedAt && Date.now() - Date.parse(header.extractionStartedAt) < STALE_EXTRACTION_MS) {
    return fail("Extraction is already running for this statement. Refresh in a moment.");
  }
  if (base.accounts.length === 0) return fail("No GL accounts are visible to your role, so lines cannot be mapped.");

  // Claim the statement so two extractions cannot run at once.
  const { data: claimed } = await ctx.supabase.from("operating_statements")
    .update({ status: "processing", extraction_started_at: new Date().toISOString(), extraction_error: null })
    .eq("id", id).eq("status", header.status).select("id");
  if (!claimed?.length) return fail("The statement changed while starting extraction. Refresh and try again.");

  try {
    const { data: docRow, error: docErr } = await ctx.supabase.from("documents").select("storage_path, file_name").eq("id", header.document.id).single();
    if (docErr || !docRow) throw new Error("The document record could not be read.");
    const { data: blob, error: dlErr } = await ctx.supabase.storage.from("documents").download(String(docRow.storage_path));
    if (dlErr || !blob) throw new Error("The stored file could not be read from document storage.");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const kind = ACCEPTED_TYPES[fileExtension(String(docRow.file_name))]?.kind;
    if (!kind) throw new Error("The stored file type is not supported.");

    const { data: rulesRaw } = await ctx.supabase.from("statement_mapping_rules")
      .select("normalized_label, asset_class, gl_account_id").eq("organization_id", ctx.orgId);
    const rules: MappingRule[] = (rulesRaw ?? []).map((r) => ({
      normalizedLabel: String(r.normalized_label), assetClass: (r.asset_class as string | null) ?? null, glAccountId: String(r.gl_account_id),
    }));

    const result = (await replayFixture(bytes, kind)) ?? await extractStatement({
      fileName: String(docRow.file_name), kind, bytes,
      propertyName: header.propertyName, propertyCode: header.propertyCode,
      assetClass: header.assetClass ?? header.propertyAssetClass,
      statementType: header.statementType, periodStart: header.periodStart, periodEnd: header.periodEnd, basis: header.basis,
      categories: base.categories,
    });
    const prepared = prepareLines({
      extraction: result.extraction, categories: base.categories, accounts: base.accounts, rules,
      assetClass: header.assetClass ?? header.propertyAssetClass,
    });

    // Old lines are replaced and the extraction recorded in one transaction
    // (earlier commentary is cleared there too): a failed write keeps the
    // previous lines intact.
    const rep = await ctx.supabase.rpc("replace_statement_lines", {
      p_statement: id, p_lines: prepared, p_extraction: { model: result.model, meta: result.meta },
    });
    if (rep.error) throw new Error(describeDbError(rep.error, "statement lines"));
    await storeValidation(ctx, id);

    const used = prepared.filter((l) => l.mapping_source === "preference").map((l) => normalizeLabel(l.source_label));
    if (used.length) {
      await ctx.supabase.from("statement_mapping_rules").update({ last_used_at: new Date().toISOString() })
        .eq("organization_id", ctx.orgId).in("normalized_label", used);
    }
    refresh(id);
    const lines = prepared.filter((l) => l.row_type === "line");
    const review = lines.filter((l) => l.mapping_status === "needs_review").length;
    return ok(`Extracted ${lines.length} account line(s)${prepared.length > lines.length ? ` and ${prepared.length - lines.length} total/heading row(s)` : ""}. ${review} need review.`);
  } catch (error) {
    const { message } = describeAiError(error);
    await ctx.supabase.from("operating_statements").update({ status: "failed", extraction_error: message }).eq("id", id);
    refresh(id);
    return fail(message);
  }
}

async function storeValidation(ctx: ActionContext, id: string) {
  const fresh = await loadStatementBase(id);
  if (!fresh || fresh.header.status === "approved") return fresh;
  await ctx.supabase.from("operating_statements")
    .update({ validation_results: fresh.validation, validated_at: fresh.validation.checkedAt }).eq("id", id);
  return fresh;
}

// ---------------------------------------------------------------------------
// Mapping review
// ---------------------------------------------------------------------------

const lineSchema = z.object({
  statement_id: f.uuid("Statement"),
  line_id: f.uuid("Line"),
  decision: z.enum(["map", "exclude"]),
  row_type: z.enum(["line", "subtotal", "total", "heading"]),
  gl_account_id: f.optionalUuid(),
  amount: f.optionalMoney("Amount", { allowNegative: true }),
  notes: f.optionalText(500),
  save_rule: f.checkbox(),
  rule_scope: z.enum(["asset_class", "all"]).default("asset_class"),
});

export async function saveLineMapping(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("statements.write");
  if (isFailure(ctx)) return ctx;
  const p = parseForm(lineSchema, formData);
  if ("ok" in p) return p;
  const base = await loadStatementBase(p.statement_id);
  if (!base) return fail("Statement not found.");
  if (base.header.status !== "processed") return fail(`Lines can be reviewed only after extraction and before approval (status: ${base.header.status}).`);
  const line = base.lines.find((l) => l.id === p.line_id);
  if (!line) return fail("Line not found.");
  const now = new Date().toISOString();

  const patch: Record<string, unknown> = { row_type: p.row_type, reviewed_by: ctx.userId, reviewed_at: now, notes: p.notes };
  if (p.row_type !== "line") {
    Object.assign(patch, { mapping_status: "excluded", gl_account_id: null, category: null, mapping_source: "user", notes: p.notes ?? `Marked as ${p.row_type} by a reviewer: not posted.` });
  } else if (p.decision === "exclude") {
    if (!p.notes) return fail("Give a reason for excluding this line.", { notes: "A reason is required; excluded lines are not posted." });
    Object.assign(patch, { mapping_status: "excluded", gl_account_id: null, category: null, mapping_source: "user" });
  } else {
    if (!p.gl_account_id) return fail("Choose the GL account for this line.", { gl_account_id: "Choose an account." });
    const account = base.accounts.find((a) => a.id === p.gl_account_id && a.isActive);
    if (!account) return fail("Choose an active account.", { gl_account_id: "Account not found or inactive." });
    const statementClass = base.header.assetClass ?? base.header.propertyAssetClass;
    if (account.assetClass && account.assetClass !== statementClass) {
      return fail(`${account.accountNumber} ${account.name} is only for ${account.assetClass} properties.`, { gl_account_id: "This account belongs to another asset class." });
    }
    const category = base.categories.find((c) => c.code === account.category) ?? null;
    const meta = base.header.meta;
    const re = renormalizeLine({
      sourceAmount: line.sourceAmount, periodAmounts: line.periodAmounts, section: line.section, category,
      units: meta?.document.units ?? "ones", expenseSign: meta?.document.expense_sign ?? "positive",
    });
    // An amount typed by the reviewer wins over the recomputed one, and is flagged.
    const edited = p.amount !== null && p.amount !== line.actualAmount;
    const actual = edited ? p.amount : (re.actual ?? line.actualAmount);
    if (actual === null) return fail("Enter the amount for this line.", { amount: "No amount was read from the document." });
    Object.assign(patch, {
      gl_account_id: account.id, category: account.category, mapping_status: "approved",
      mapping_source: account.id === line.suggestedGlAccountId ? (line.mappingSource ?? "ai") : "user",
      actual_amount: actual, amount_edited: line.amountEdited || edited, period_amounts: re.periodAmounts,
    });
    if (edited && !p.notes) patch.notes = `Amount corrected by reviewer (document value: ${line.sourceAmount ?? "blank"}).`;
  }

  const { error, count } = await ctx.supabase.from("operating_statement_lines").update(patch, { count: "exact" }).eq("id", line.id).eq("statement_id", p.statement_id);
  if (error) return fail(describeDbError(error, "line"));
  if (!count) return notChanged("line");

  if (p.save_rule && p.decision === "map" && p.row_type === "line" && p.gl_account_id) {
    const label = normalizeLabel(line.sourceLabel ?? line.label);
    const scope = p.rule_scope === "all" ? null : (base.header.assetClass ?? base.header.propertyAssetClass);
    if (label) {
      let q = ctx.supabase.from("statement_mapping_rules").select("id").eq("organization_id", ctx.orgId).eq("normalized_label", label);
      q = scope === null ? q.is("asset_class", null) : q.eq("asset_class", scope);
      const { data: existing } = await q.maybeSingle();
      const res = existing
        ? await ctx.supabase.from("statement_mapping_rules").update({ gl_account_id: p.gl_account_id, example_label: line.sourceLabel ?? line.label }).eq("id", existing.id)
        : await ctx.supabase.from("statement_mapping_rules").insert({
            organization_id: ctx.orgId, normalized_label: label, asset_class: scope, gl_account_id: p.gl_account_id,
            example_label: line.sourceLabel ?? line.label, created_by: ctx.userId,
          });
      if (res.error) return fail(`The line was saved, but the mapping preference was not: ${describeDbError(res.error, "mapping preference")}`);
    }
  }
  await storeValidation(ctx, p.statement_id);
  refresh(p.statement_id);
  return ok(p.save_rule ? "Line saved, and the mapping will be suggested on future uploads." : "Line saved.");
}

export async function approveSuggestedMappings(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("statements.write");
  if (isFailure(ctx)) return ctx;
  const p = parseForm(idSchema, formData);
  if ("ok" in p) return p;
  const { data, error } = await ctx.supabase.from("operating_statement_lines")
    .update({ mapping_status: "approved", reviewed_by: ctx.userId, reviewed_at: new Date().toISOString() })
    .eq("statement_id", p.statement_id).eq("row_type", "line").eq("mapping_status", "suggested")
    .not("gl_account_id", "is", null).not("actual_amount", "is", null).select("id");
  if (error) return fail(describeDbError(error, "lines"));
  await storeValidation(ctx, p.statement_id);
  refresh(p.statement_id);
  return ok(`${data?.length ?? 0} suggested mapping(s) approved. Lines flagged for review still need individual decisions.`);
}

const accountSchema = z.object({
  statement_id: f.optionalUuid(),
  account_number: z.string().trim().toUpperCase().regex(/^[0-9]{3,8}(-[0-9A-Z]{1,6})?$/, "Use 3–8 digits, optionally followed by -SUFFIX."),
  name: f.text(120, "Account name"),
  category: z.string().regex(/^[a-z_]+$/, "Choose a standard category."),
  asset_class: z.preprocess((v) => (v === "" || v === "all" ? null : v), z.enum(ASSET_CLASSES).nullable()),
});

/** Custom categories: an organization account that rolls up to a standard category. */
export async function createCustomAccount(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("financials.write");
  if (isFailure(ctx)) return ctx;
  const p = parseForm(accountSchema, formData);
  if ("ok" in p) return p;
  const { data: cat } = await ctx.supabase.from("financial_categories").select("section").eq("code", p.category).maybeSingle();
  if (!cat) return fail("Choose a standard category.", { category: "Unknown category." });
  const { error } = await ctx.supabase.from("gl_accounts").insert({
    organization_id: ctx.orgId, account_number: p.account_number, name: p.name, category: p.category, asset_class: p.asset_class,
    account_type: cat.section === "revenue" ? "income" : "expense", sort_order: 900,
  });
  if (error) return fail(describeDbError(error, "account"));
  refresh(p.statement_id ?? undefined);
  return ok(`Account ${p.account_number} ${p.name} created. It rolls up to the chosen standard category in every report.`);
}

const detailsSchema = z.object({
  statement_id: f.uuid("Statement"),
  asset_class: z.enum(ASSET_CLASSES),
  statement_type: z.enum(["monthly", "quarterly", "annual"]),
  period: f.month("First month"),
  basis: z.enum(["actual", "budget"]),
});

export async function updateStatementDetails(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("statements.write");
  if (isFailure(ctx)) return ctx;
  const p = parseForm(detailsSchema, formData);
  if ("ok" in p) return p;
  const { data: current } = await ctx.supabase.from("operating_statements").select("status").eq("id", p.statement_id).maybeSingle();
  if (!current) return fail("Statement not found.");
  if (["approved", "processing", "discarded"].includes(String(current.status))) return fail(`The statement is ${current.status} and cannot be changed.`);
  const { error, count } = await ctx.supabase.from("operating_statements").update({
    asset_class: p.asset_class, statement_type: p.statement_type, basis: p.basis,
    period_start: p.period, period_end: periodEndFor(p.period, p.statement_type),
  }, { count: "exact" }).eq("id", p.statement_id);
  if (error) return fail(describeDbError(error, "statement"));
  if (!count) return notChanged("statement");
  await storeValidation(ctx, p.statement_id);
  refresh(p.statement_id);
  return ok("Statement details updated.");
}

// ---------------------------------------------------------------------------
// Approval, discard, delete
// ---------------------------------------------------------------------------

const approveSchema = z.object({
  statement_id: f.uuid("Statement"),
  replace_existing: f.checkbox(),
  acknowledge_warnings: f.checkbox(),
});

export async function approveStatement(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("statements.write");
  if (isFailure(ctx)) return ctx;
  const p = parseForm(approveSchema, formData);
  if ("ok" in p) return p;
  // Validate again on the server; never rely on what the page showed.
  const fresh = await storeValidation(ctx, p.statement_id);
  if (!fresh) return fail("Statement not found.");
  if (fresh.header.status !== "processed") return fail(`Only an extracted, reviewed statement can be approved (status: ${fresh.header.status}).`);
  if (!fresh.validation.canApprove) return fail(`Resolve the ${fresh.validation.counts.errors} blocking issue(s) first.`);
  if (fresh.validation.counts.warnings > 0 && !p.acknowledge_warnings) {
    return fail("Confirm that you reviewed the warnings.", { acknowledge_warnings: "Required while there are warnings." });
  }
  const { data, error } = await ctx.supabase.rpc("approve_operating_statement", { p_statement: p.statement_id, p_replace: p.replace_existing });
  if (error) {
    if (error.code === "23505" && error.message.includes("collide")) {
      return fail(`${error.message}. Tick the "Replace the … existing records" box only if this statement should supersede them.`, { replace_existing: "Existing records for these accounts and months." });
    }
    return fail(error.code === "23505" ? "Another statement for this property, period and basis is already approved." : describeDbError(error, "statement"));
  }
  const r = data as { posting_target: string; inserted: number; replaced: number; note: string | null };
  revalidatePath("/", "layout");
  const msg = r.posting_target === "ledger"
    ? `Approved. ${r.inserted} ledger record(s) posted${r.replaced ? `, replacing ${r.replaced} existing record(s)` : ""}. Asset and portfolio reports now include them.`
    : r.posting_target === "budget_draft"
      ? `Approved. A draft budget with ${r.inserted} line(s) was created; approve it in Asset Management to make it the budget of record.`
      : `Approved as a statement of record. ${r.note ?? ""}`;
  return ok(msg.trim());
}

export async function discardStatement(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("statements.write");
  if (isFailure(ctx)) return ctx;
  const p = parseForm(idSchema, formData);
  if ("ok" in p) return p;
  const { data, error } = await ctx.supabase.from("operating_statements").update({ status: "discarded" })
    .eq("id", p.statement_id).in("status", ["pending", "processed", "failed"]).select("id");
  if (error) return fail(describeDbError(error, "statement"));
  if (!data?.length) return fail("Only a statement that is not approved or extracting can be discarded.");
  refresh(p.statement_id);
  return ok("Statement discarded. Nothing was posted; the file is kept for the record.");
}

export async function restoreStatement(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("statements.write");
  if (isFailure(ctx)) return ctx;
  const p = parseForm(idSchema, formData);
  if ("ok" in p) return p;
  const { data: s } = await ctx.supabase.from("operating_statements").select("status, extracted_at").eq("id", p.statement_id).maybeSingle();
  if (!s || s.status !== "discarded") return fail("Only a discarded statement can be restored.");
  const { error, count } = await ctx.supabase.from("operating_statements").update({ status: s.extracted_at ? "processed" : "pending" }, { count: "exact" }).eq("id", p.statement_id);
  if (error) return fail(describeDbError(error, "statement"));
  if (!count) return notChanged("statement");
  await storeValidation(ctx, p.statement_id);
  refresh(p.statement_id);
  return ok("Statement restored.");
}

export async function deleteStatement(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("statements.write");
  if (isFailure(ctx)) return ctx;
  if (!hasPermission(ctx, "documents.write")) return fail("Your role cannot delete documents.");
  const p = parseForm(idSchema, formData);
  if ("ok" in p) return p;
  const { data: s } = await ctx.supabase.from("operating_statements").select("status, source").eq("id", p.statement_id).maybeSingle();
  if (!s) return fail("Statement not found.");
  if (s.source !== "uploaded") return fail("Only uploaded statements can be deleted.");
  if (s.status === "approved" || s.status === "processing") return fail(`A statement that is ${s.status} cannot be deleted.`);
  // 1. The statement and its lines go in one transaction, with the status
  //    re-checked under a row lock. 2. The file is removed while its document
  //    row still grants access. 3. The document row is removed.
  const { data: removed, error: delError } = await ctx.supabase.rpc("delete_uploaded_statement", { p_statement: p.statement_id });
  if (delError) return fail(describeDbError(delError, "statement"));
  const doc = removed as { document_id: string | null; storage_path: string | null } | null;
  if (doc?.document_id) {
    if (doc.storage_path) {
      const rm = await ctx.supabase.storage.from("documents").remove([doc.storage_path]);
      if (rm.error) return fail(`The statement was deleted, but its file could not be removed (${rm.error.message}). The document record is kept so the file can be removed later.`);
    }
    const delDoc = await ctx.supabase.from("documents").delete().eq("id", doc.document_id);
    if (delDoc.error) return fail(`The statement and its file were deleted, but the document record was not: ${delDoc.error.message}`);
  }
  revalidatePath("/ai-analysis");
  redirect("/ai-analysis");
}

// ---------------------------------------------------------------------------
// AI commentary
// ---------------------------------------------------------------------------

const analysisSchema = z.object({
  statement_id: f.uuid("Statement"),
  compare: z.enum(["prior_period", "prior_year", "budget", "custom"]),
  from: z.preprocess((v) => (v === "" ? undefined : v), z.string().regex(/^\d{4}-(0[1-9]|1[0-2])(-01)?$/).optional()),
});

export async function runAnalysis(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("statements.analyze");
  if (isFailure(ctx)) return ctx;
  const p = parseForm(analysisSchema, formData);
  if ("ok" in p) return p;
  const review = await loadStatementReview(p.statement_id, { compare: p.compare, from: p.from });
  if (!review) return fail("Statement not found.");
  if (!review.header.meta) return fail("Extract the statement before generating commentary.");
  if (review.header.status !== "approved" && !review.validation.canApprove) {
    return fail("Finish the mapping review and resolve the blocking validation issues first, so the commentary describes reviewed figures.");
  }
  const call = (status: string, summary: unknown, model: string | null, error: string | null) =>
    ctx.supabase.rpc("record_statement_analysis", { p_statement: p.statement_id, p_status: status, p_summary: summary, p_model: model, p_error: error });

  const start = await call("running", null, null, null);
  if (start.error) return fail(describeDbError(start.error, "analysis"));
  try {
    const result = await generateCommentary(review.facts);
    const stored: StoredAnalysis = {
      version: 1, generatedAt: new Date().toISOString(), model: result.model,
      comparison: review.facts.comparison ? review.comparison.window : null,
      facts: review.facts, commentary: result.commentary, verification: result.verification, usage: result.usage,
    };
    const done = await call("completed", stored, result.model, null);
    if (done.error) return fail(describeDbError(done.error, "analysis"));
    refresh(p.statement_id);
    const v = result.verification;
    return ok(`Commentary generated: ${v.verifiedCount} of ${v.total} observation(s) fully matched the figures${v.summaryVerified ? "" : "; the summary has unmatched figures"}. Review it before relying on it.`);
  } catch (error) {
    const { message } = describeAiError(error);
    await call("failed", null, null, message);
    refresh(p.statement_id);
    return fail(message);
  }
}

export async function markAnalysisReviewed(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const ctx = await authorize("statements.analyze");
  if (isFailure(ctx)) return ctx;
  const p = parseForm(idSchema, formData);
  if ("ok" in p) return p;
  const { error } = await ctx.supabase.rpc("mark_statement_analysis_reviewed", { p_statement: p.statement_id });
  if (error) return fail(describeDbError(error, "analysis"));
  refresh(p.statement_id);
  return ok("Commentary marked as reviewed.");
}
