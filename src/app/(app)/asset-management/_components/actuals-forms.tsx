"use client";

import { Plus } from "lucide-react";
import { usePermissions } from "@/components/auth/session-context";
import { ConfirmAction, FormDialog, Hidden, TextField } from "@/components/forms/form-kit";
import { Button } from "@/components/ui/button";
import { formatAccounting, formatDate, formatMonthLong } from "@/lib/format";
import { deleteManualEntry, postActuals } from "../actions";

export interface AccountOption {
  id: string;
  accountNumber: string;
  name: string;
  section: string;
  isContra: boolean;
}

const SECTION_LABEL: Record<string, string> = {
  revenue: "Revenue",
  operating_expense: "Operating expenses",
  capital: "Capital (below NOI)",
  non_operating: "Non-operating (below NOI)",
};

/** Post one month of actuals by GL account. Entries are tagged as manual. */
export function PostActualsDialog({ propertyId, accounts, defaultMonth }: { propertyId: string; accounts: AccountOption[]; defaultMonth: string }) {
  const can = usePermissions();
  if (!can("financials.write")) return null;
  const sections = ["revenue", "operating_expense", "capital", "non_operating"].map((s) => ({ s, rows: accounts.filter((a) => a.section === s) })).filter((g) => g.rows.length);
  return (
    <FormDialog
      wide
      title="Record monthly actuals"
      description="Amounts are added to any actuals already recorded for the month. Use negative amounts for contra-revenue (vacancy, concessions, bad debt) and for corrections. Reports include a month once it has ended; entries for the current month are saved now and reported from the 1st of next month."
      action={postActuals}
      submitLabel="Post actuals"
      trigger={<Button size="sm"><Plus aria-hidden /> Record actuals</Button>}
    >
      <Hidden name="property_id" value={propertyId} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <TextField name="period" label="Month" type="month" required defaultValue={defaultMonth} />
        <TextField name="description" label="Reference / memo" className="sm:col-span-2" maxLength={500} />
      </div>
      <div className="max-h-[48dvh] space-y-4 overflow-y-auto rounded-lg border border-border p-3">
        {sections.map(({ s, rows }) => (
          <fieldset key={s} className="space-y-1.5">
            <legend className="text-[11px] font-semibold tracking-wide text-navy-500 uppercase">{SECTION_LABEL[s]}</legend>
            {rows.map((a) => (
              <AmountRow key={a.id} account={a} />
            ))}
          </fieldset>
        ))}
      </div>
    </FormDialog>
  );
}

function AmountRow({ account }: { account: AccountOption }) {
  const id = `amt_${account.id}`;
  return (
    <div className="grid grid-cols-[1fr_9rem] items-center gap-3">
      <label htmlFor={id} className="text-[13px] text-navy-800">
        <span className="tabular text-muted-foreground">{account.accountNumber}</span> {account.name}
        {account.isContra ? <span className="ml-1 text-[11px] text-muted-foreground">(enter as negative)</span> : null}
      </label>
      <input
        id={id} name={id} inputMode="decimal" placeholder="—"
        className="tabular h-8 rounded-md border border-input bg-white px-2 text-right text-[13px] focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:outline-none"
      />
    </div>
  );
}

export interface ManualEntryView {
  id: string;
  period: string;
  accountNumber: string;
  accountName: string;
  amount: number;
  description: string | null;
  createdAt: string;
}

export function ManualEntriesList({ entries }: { entries: ManualEntryView[] }) {
  const can = usePermissions();
  if (entries.length === 0) {
    return <p className="px-5 py-4 text-[13px] text-muted-foreground">No manually recorded entries. Imported and system-generated actuals are not listed here.</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-[13px]">
        <thead className="bg-navy-50/70 text-[11px] font-semibold tracking-wide text-navy-600 uppercase">
          <tr>
            <th className="px-5 py-2 text-left">Month</th>
            <th className="px-3 py-2 text-left">Account</th>
            <th className="px-3 py-2 text-left">Memo</th>
            <th className="px-3 py-2 text-right">Amount</th>
            <th className="px-3 py-2 text-right">Recorded</th>
            <th className="w-10 px-3 py-2"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody className="tabular divide-y divide-border/70">
          {entries.map((e) => (
            <tr key={e.id}>
              <td className="px-5 py-2">{formatMonthLong(e.period)}</td>
              <td className="px-3 py-2">{e.accountNumber} {e.accountName}</td>
              <td className="max-w-[200px] truncate px-3 py-2 text-muted-foreground">{e.description ?? "—"}</td>
              <td className="px-3 py-2 text-right">{formatAccounting(e.amount, { cents: true })}</td>
              <td className="px-3 py-2 text-right text-muted-foreground">{formatDate(e.createdAt)}</td>
              <td className="px-3 py-1 text-right">
                {can("financials.write") ? (
                  <ConfirmAction
                    title="Delete this entry?"
                    description={<p>{e.accountNumber} {e.accountName}, {formatMonthLong(e.period)}: {formatAccounting(e.amount, { cents: true })}. The deletion is recorded in the property history.</p>}
                    action={deleteManualEntry}
                    fields={{ id: e.id }}
                  />
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
