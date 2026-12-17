"use client";

import { useId, useState } from "react";
import { ActionForm, FieldGrid, SelectField, TextField } from "@/components/forms/form-kit";
import { fail, type ActionResult } from "@/lib/actions/result";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { finalizeStatementUpload, prepareStatementUpload } from "../actions";

/**
 * The file goes from the browser straight to Supabase Storage under the
 * signed-in user's session (storage policies decide), never through the app
 * server, so the hosting platform's request-size cap does not apply. The
 * server checks the form before the upload and the stored file after it.
 */
async function uploadViaStorage(prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const file = formData.get("file");
  formData.delete("file");
  if (!(file instanceof File) || file.size === 0) return fail("Choose a statement file.", { file: "Choose a PDF, Excel or CSV file." });
  formData.set("file_name", file.name);
  formData.set("file_size", String(file.size));

  const prepared = await prepareStatementUpload(prev, formData);
  if (!prepared.ok || !prepared.upload) return prepared;

  const supabase = createSupabaseBrowserClient();
  if (!supabase) return fail("Storage is not configured.");
  const { error } = await supabase.storage
    .from("documents")
    .upload(prepared.upload.path, file, { contentType: prepared.upload.contentType, upsert: false });
  if (error) return fail(`The file could not be uploaded: ${error.message}. Check your connection and try again.`);

  formData.set("storage_path", prepared.upload.path);
  return finalizeStatementUpload(prev, formData);
}

interface PropertyOption {
  id: string;
  name: string;
  code: string;
  assetClass: string;
}

const CLASS_LABEL: Record<string, string> = { multifamily: "Multifamily", retail: "Retail", office: "Office" };

/** Upload with the identification the workflow needs; the stored file is checked on the server. */
export function UploadForm({ properties, defaultMonth }: { properties: PropertyOption[]; defaultMonth: string }) {
  const [propertyId, setPropertyId] = useState("");
  const [assetClass, setAssetClass] = useState("");
  const fileId = useId();
  return (
    <ActionForm action={uploadViaStorage} submitLabel="Upload statement" pendingLabel="Uploading…">
      <div className="space-y-1.5">
        <label htmlFor={`${fileId}-p`} className="text-[12.5px] font-medium text-navy-800">Property<span className="text-danger" aria-hidden> *</span></label>
        <select
          id={`${fileId}-p`} name="property_id" required value={propertyId}
          onChange={(e) => {
            setPropertyId(e.target.value);
            const p = properties.find((x) => x.id === e.target.value);
            if (p) setAssetClass(p.assetClass);
          }}
          className="h-9 w-full rounded-lg border border-input bg-white px-3 pr-8 text-[13.5px] text-navy-900 shadow-xs focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none"
        >
          <option value="">Select a property</option>
          {properties.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.code})</option>)}
        </select>
      </div>
      <FieldGrid>
        <div className="space-y-1.5">
          <label htmlFor={`${fileId}-a`} className="text-[12.5px] font-medium text-navy-800">Asset class<span className="text-danger" aria-hidden> *</span></label>
          <select
            id={`${fileId}-a`} name="asset_class" required value={assetClass} onChange={(e) => setAssetClass(e.target.value)}
            className="h-9 w-full rounded-lg border border-input bg-white px-3 pr-8 text-[13.5px] text-navy-900 shadow-xs focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none"
          >
            <option value="">Select</option>
            {Object.entries(CLASS_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <SelectField
          name="statement_type" label="Statement type" required defaultValue="monthly"
          options={[{ value: "monthly", label: "Monthly" }, { value: "quarterly", label: "Quarterly" }, { value: "annual", label: "Annual" }]}
        />
        <TextField name="period" label="First month of the period" type="month" required defaultValue={defaultMonth} hint="Quarterly and annual statements cover 3 and 12 months from here." />
        <SelectField
          name="basis" label="Figures" required defaultValue="actual"
          options={[{ value: "actual", label: "Actuals" }, { value: "budget", label: "Budget" }]}
        />
      </FieldGrid>
      <div className="space-y-1.5">
        <label htmlFor={fileId} className="text-[12.5px] font-medium text-navy-800">Statement file<span className="text-danger" aria-hidden> *</span></label>
        <input
          id={fileId} name="file" type="file" required accept=".pdf,.xlsx,.xls,.csv,application/pdf,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="block w-full rounded-lg border border-dashed border-navy-200 bg-white px-3 py-2 text-[13px] text-navy-800 file:mr-3 file:rounded-md file:border-0 file:bg-navy-50 file:px-2.5 file:py-1 file:text-[12.5px] file:font-medium file:text-navy-800"
        />
        <p className="text-[11.5px] text-muted-foreground">PDF, Excel (.xlsx, .xls) or CSV, up to 8 MB. Stored privately for your organization.</p>
      </div>
    </ActionForm>
  );
}
