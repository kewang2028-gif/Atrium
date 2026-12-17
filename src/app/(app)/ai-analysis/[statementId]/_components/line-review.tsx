"use client";

import { Pencil, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { StatusBadge } from "@/components/data/badges";
import { ActionForm, CheckboxField, FieldGrid, FormDialog, Hidden, MoneyField, SelectField, TextareaField, TextField } from "@/components/forms/form-kit";
import { Button } from "@/components/ui/button";
import { formatAccounting } from "@/lib/format";
import { cn } from "@/lib/utils";
import { approveSuggestedMappings, createCustomAccount, saveLineMapping } from "../../actions";
import { MAPPING_STATUS } from "../../_components/status";

export interface LineView {
  id: string;
  lineOrder: number;
  label: string;
  sourceLabel: string | null;
  sourceAccountCode: string | null;
  sourceLocation: string | null;
  section: string;
  rowType: string;
  sourceAmount: number | null;
  actualAmount: number | null;
  budgetAmount: number | null;
  priorAmount: number | null;
  monthsCount: number;
  glAccountId: string | null;
  category: string | null;
  suggestedCategory: string | null;
  mappingConfidence: number | null;
  mappingSource: string | null;
  mappingStatus: string;
  mappingReason: string | null;
  amountEdited: boolean;
  notes: string | null;
  reviewedBy: string | null;
  issueCount: number;
}

export interface AccountOption {
  id: string;
  label: string;
  category: string;
  categoryName: string;
  section: string;
}

const SECTION_LABEL: Record<string, string> = {
  revenue: "Revenue", operating_expense: "Operating expense", capital: "Capital", non_operating: "Non-operating", other: "Other", unknown: "—",
};

type Filter = "all" | "open" | "lines" | "excluded";

export function LineReviewTable({
  statementId, lines, accounts, categoryNames, editable, canCreateAccount, assetClass,
}: {
  statementId: string;
  lines: LineView[];
  accounts: AccountOption[];
  categoryNames: Record<string, string>;
  editable: boolean;
  canCreateAccount: boolean;
  assetClass: string;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const accountLabel = useMemo(() => new Map(accounts.map((a) => [a.id, a.label])), [accounts]);
  const suggested = lines.filter((l) => l.rowType === "line" && l.mappingStatus === "suggested").length;
  const open = lines.filter((l) => l.rowType === "line" && (l.mappingStatus === "suggested" || l.mappingStatus === "needs_review")).length;
  const shown = lines.filter((l) =>
    filter === "all" ? true
      : filter === "open" ? l.rowType === "line" && (l.mappingStatus === "suggested" || l.mappingStatus === "needs_review")
        : filter === "lines" ? l.rowType === "line" && l.mappingStatus !== "excluded"
          : l.mappingStatus === "excluded");

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-2.5">
        <div role="radiogroup" aria-label="Show lines" className="inline-flex rounded-lg bg-navy-900/[0.06] p-0.5">
          {([["all", `All rows (${lines.length})`], ["open", `To review (${open})`], ["lines", "Posted lines"], ["excluded", "Not posted"]] as Array<[Filter, string]>).map(([v, label]) => (
            <button key={v} type="button" role="radio" aria-checked={filter === v} onClick={() => setFilter(v)}
              className={cn("h-7 rounded-md px-2.5 text-[12px] font-medium", filter === v ? "bg-white text-navy-900 shadow-sm" : "text-navy-600 hover:text-navy-900")}>
              {label}
            </button>
          ))}
        </div>
        {editable ? (
          <div className="flex flex-wrap items-center gap-2">
            {canCreateAccount ? <NewAccountDialog statementId={statementId} categoryNames={categoryNames} assetClass={assetClass} /> : null}
            {suggested > 0 ? (
              <ActionForm action={approveSuggestedMappings} submitLabel={`Approve ${suggested} suggested`} className="space-y-0" inlineSuccess>
                <Hidden name="statement_id" value={statementId} />
              </ActionForm>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="relative max-h-[640px] overflow-auto">
        <table className="tabular w-full min-w-[980px] text-[12.5px]">
          <caption className="sr-only">Extracted statement rows with their mapping</caption>
          <thead className="sticky top-0 z-10 bg-navy-50 text-left text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
            <tr>
              <th scope="col" className="w-10 px-3 py-2 text-right">#</th>
              <th scope="col" className="px-3 py-2">Original row</th>
              <th scope="col" className="px-3 py-2">Section</th>
              <th scope="col" className="px-3 py-2 text-right">As printed</th>
              <th scope="col" className="px-3 py-2 text-right">To post</th>
              <th scope="col" className="px-3 py-2">Mapping</th>
              <th scope="col" className="px-3 py-2">Status</th>
              <th scope="col" className="px-3 py-2"><span className="sr-only">Review</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((l) => {
              const isLine = l.rowType === "line";
              const st = MAPPING_STATUS[l.mappingStatus] ?? { label: l.mappingStatus, tone: "neutral" as const };
              return (
                <tr key={l.id} className={cn("border-t border-border/60 align-top", !isLine && "bg-navy-50/40", l.mappingStatus === "needs_review" && "bg-warning-soft/40")}>
                  <td className="px-3 py-2 text-right text-navy-500">{l.lineOrder}</td>
                  <td className="max-w-[280px] px-3 py-2">
                    <p className={cn("break-words text-navy-900", !isLine && "font-semibold")}>{l.sourceLabel ?? l.label}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {[l.sourceAccountCode ? `Acct ${l.sourceAccountCode}` : null, l.sourceLocation, !isLine ? l.rowType : null].filter(Boolean).join(" · ")}
                    </p>
                  </td>
                  <td className="px-3 py-2 text-navy-700">{SECTION_LABEL[l.section] ?? l.section}</td>
                  <td className="px-3 py-2 text-right text-navy-700">{l.sourceAmount === null ? <span className="text-muted-foreground">blank</span> : formatAccounting(l.sourceAmount, { cents: true })}</td>
                  <td className="px-3 py-2 text-right font-medium text-navy-900">
                    {isLine && l.mappingStatus !== "excluded" ? formatAccounting(l.actualAmount, { cents: true }) : <span className="text-muted-foreground">—</span>}
                    {l.amountEdited ? <span className="block text-[10.5px] font-normal text-warning">edited</span> : null}
                    {l.monthsCount > 0 ? <span className="block text-[10.5px] font-normal text-muted-foreground">{l.monthsCount} months</span> : null}
                  </td>
                  <td className="max-w-[300px] px-3 py-2">
                    {isLine && l.glAccountId ? (
                      <p className="text-navy-900">{accountLabel.get(l.glAccountId) ?? "Account not visible"}</p>
                    ) : isLine && l.mappingStatus !== "excluded" ? (
                      <p className="text-warning">Not mapped{l.suggestedCategory ? ` (suggested: ${categoryNames[l.suggestedCategory] ?? l.suggestedCategory})` : ""}</p>
                    ) : null}
                    {l.mappingReason && l.mappingStatus !== "approved" ? (
                      <p className="mt-0.5 flex gap-1 text-[11px] text-muted-foreground">
                        {l.mappingSource === "ai" ? <Sparkles className="mt-0.5 size-3 shrink-0 text-gold-600" aria-label="AI suggestion" /> : null}
                        <span>{l.mappingReason}</span>
                      </p>
                    ) : null}
                    {l.notes ? <p className="mt-0.5 text-[11px] text-navy-600">{l.notes}</p> : null}
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge label={st.label} tone={st.tone} />
                    {l.mappingConfidence !== null && l.mappingStatus !== "approved" && l.mappingSource === "ai" ? (
                      <span className="mt-1 block text-[11px] text-muted-foreground">{Math.round(l.mappingConfidence * 100)}% confidence</span>
                    ) : null}
                    {l.issueCount > 0 ? <span className="mt-1 block text-[11px] text-warning">{l.issueCount} issue(s)</span> : null}
                  </td>
                  <td className="px-3 py-2 text-right">
                    {editable ? <LineDialog statementId={statementId} line={l} accounts={accounts} categoryNames={categoryNames} /> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {shown.length === 0 ? <p className="px-5 py-6 text-center text-[13px] text-muted-foreground">No rows in this view.</p> : null}
      </div>
    </div>
  );
}

function LineDialog({ statementId, line, accounts, categoryNames }: { statementId: string; line: LineView; accounts: AccountOption[]; categoryNames: Record<string, string> }) {
  const [rowType, setRowType] = useState(line.rowType);
  const [decision, setDecision] = useState<"map" | "exclude">(line.mappingStatus === "excluded" && line.rowType === "line" ? "exclude" : "map");
  const grouped = useMemo(() => {
    const m = new Map<string, AccountOption[]>();
    for (const a of accounts) m.set(a.categoryName, [...(m.get(a.categoryName) ?? []), a]);
    return [...m];
  }, [accounts]);
  const defaultAccount = line.glAccountId ?? "";
  return (
    <FormDialog
      wide
      trigger={<Button variant="ghost" size="sm" aria-label={`Review row ${line.lineOrder}: ${line.label}`}><Pencil aria-hidden /> Review</Button>}
      title="Review statement row"
      description="The original label and value stay as read from the document. Your decision is recorded with your name."
      action={saveLineMapping}
      submitLabel="Save decision"
    >
      <Hidden name="statement_id" value={statementId} />
      <Hidden name="line_id" value={line.id} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg bg-navy-50/60 px-3 py-2.5 text-[12.5px]">
        <dt className="text-muted-foreground">Original label</dt><dd className="font-medium text-navy-900">{line.sourceLabel ?? line.label}</dd>
        <dt className="text-muted-foreground">Value as printed</dt><dd className="tabular text-navy-900">{line.sourceAmount === null ? "blank" : formatAccounting(line.sourceAmount, { cents: true })}</dd>
        <dt className="text-muted-foreground">Section in document</dt><dd className="text-navy-900">{SECTION_LABEL[line.section] ?? line.section}</dd>
        {line.budgetAmount !== null ? <><dt className="text-muted-foreground">Budget column (posting sign)</dt><dd className="tabular text-navy-900">{formatAccounting(line.budgetAmount, { cents: true })}</dd></> : null}
        {line.priorAmount !== null ? <><dt className="text-muted-foreground">Prior column (posting sign)</dt><dd className="tabular text-navy-900">{formatAccounting(line.priorAmount, { cents: true })}</dd></> : null}
        {line.suggestedCategory ? <><dt className="text-muted-foreground">Suggested category</dt><dd className="text-navy-900">{categoryNames[line.suggestedCategory] ?? line.suggestedCategory}{line.mappingConfidence !== null ? ` (${Math.round(line.mappingConfidence * 100)}%)` : ""}</dd></> : null}
        {line.mappingReason ? <><dt className="text-muted-foreground">Why</dt><dd className="text-navy-800">{line.mappingReason}</dd></> : null}
      </dl>
      <FieldGrid>
        <div className="space-y-1.5">
          <label htmlFor={`rt-${line.id}`} className="text-[12.5px] font-medium text-navy-800">Row type</label>
          <select id={`rt-${line.id}`} name="row_type" value={rowType} onChange={(e) => setRowType(e.target.value)} className="h-9 w-full rounded-lg border border-input bg-white px-3 text-[13.5px]">
            <option value="line">Account line (can be posted)</option>
            <option value="subtotal">Subtotal (not posted)</option>
            <option value="total">Total (not posted)</option>
            <option value="heading">Heading (not posted)</option>
          </select>
        </div>
        {rowType === "line" ? (
          <fieldset className="space-y-1.5">
            <legend className="text-[12.5px] font-medium text-navy-800">Decision</legend>
            <div className="flex gap-3 pt-1.5 text-[13px]">
              <label className="flex items-center gap-1.5"><input type="radio" name="decision" value="map" checked={decision === "map"} onChange={() => setDecision("map")} className="accent-navy-900" /> Post to an account</label>
              <label className="flex items-center gap-1.5"><input type="radio" name="decision" value="exclude" checked={decision === "exclude"} onChange={() => setDecision("exclude")} className="accent-navy-900" /> Do not post</label>
            </div>
          </fieldset>
        ) : <Hidden name="decision" value="exclude" />}
      </FieldGrid>
      {rowType === "line" && decision === "map" ? (
        <>
          <div className="space-y-1.5">
            <label htmlFor={`acct-${line.id}`} className="text-[12.5px] font-medium text-navy-800">GL account<span className="text-danger" aria-hidden> *</span></label>
            <select id={`acct-${line.id}`} name="gl_account_id" defaultValue={defaultAccount} className="h-9 w-full rounded-lg border border-input bg-white px-3 text-[13.5px]">
              <option value="">Choose an account</option>
              {grouped.map(([cat, list]) => (
                <optgroup key={cat} label={cat}>
                  {list.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                </optgroup>
              ))}
            </select>
            <p className="text-[11.5px] text-muted-foreground">Changing the account recalculates the sign from the printed value (e.g. contra revenue is negative).</p>
          </div>
          <MoneyField name="amount" label="Amount to post (leave as is unless the extraction misread it)" defaultValue={line.actualAmount} hint={line.monthsCount > 0 ? "Editing a multi-month line's total means its months no longer add up; it will then be kept with the statement rather than posted by month." : undefined} />
          <FieldGrid>
            <CheckboxField name="save_rule" label="Remember this mapping for future uploads" hint="Matches rows with the same label." />
            <SelectField name="rule_scope" label="Apply the preference to" defaultValue="asset_class" options={[{ value: "asset_class", label: "This asset class only" }, { value: "all", label: "All asset classes" }]} />
          </FieldGrid>
        </>
      ) : null}
      <TextareaField name="notes" label={rowType === "line" && decision === "exclude" ? "Reason for not posting (required)" : "Note"} defaultValue={line.notes} rows={2} maxLength={500} />
    </FormDialog>
  );
}

const ASSET_OPTIONS = [{ value: "all", label: "All asset classes" }, { value: "multifamily", label: "Multifamily" }, { value: "retail", label: "Retail" }, { value: "office", label: "Office" }];

function NewAccountDialog({ statementId, categoryNames, assetClass }: { statementId: string; categoryNames: Record<string, string>; assetClass: string }) {
  return (
    <FormDialog
      trigger={<Button variant="outline" size="sm">New account</Button>}
      title="New custom account"
      description="A custom account keeps your own name and number but rolls up to a standard category, so NOI and every report stay consistent."
      action={createCustomAccount}
      submitLabel="Create account"
    >
      <Hidden name="statement_id" value={statementId} />
      <FieldGrid>
        <TextField name="account_number" label="Account number" required hint="3–8 digits, e.g. 6250" maxLength={15} />
        <SelectField name="asset_class" label="Used for" defaultValue={assetClass} options={ASSET_OPTIONS} />
      </FieldGrid>
      <TextField name="name" label="Account name" required maxLength={120} />
      <SelectField name="category" label="Rolls up to standard category" required placeholder="Choose a category" options={Object.entries(categoryNames).map(([value, label]) => ({ value, label }))} />
    </FormDialog>
  );
}
