import type { AuditEntry } from "@/lib/data/assets";
import { formatAccounting, formatMonthLong, titleCase } from "@/lib/format";

const TABLE_LABEL: Record<string, string> = {
  portfolios: "Portfolio", properties: "Property", units: "Unit / suite", tenants: "Tenant", leases: "Lease", lease_units: "Lease space",
  gl_accounts: "GL account", financial_records: "Actual", budgets: "Budget", budget_lines: "Budget line", capital_projects: "Capital project",
  capital_project_costs: "Capital cost", rent_receivables: "Rent receivable", vendors: "Vendor", vendor_properties: "Vendor assignment",
  maintenance_requests: "Work order", organization_members: "Member",
};

const money = (v: unknown) => formatAccounting(v === null || v === undefined ? null : Number(v), { cents: true });
const month = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? formatMonthLong(v.slice(0, 10)) : "");

function describe(e: AuditEntry): string {
  const d = e.newData ?? e.oldData ?? {};
  if (e.tableName === "financial_records" || e.tableName === "budget_lines") return `${month(d.period)} · ${money(d.amount)}`;
  if (e.tableName === "capital_project_costs") return `${String(d.cost_date ?? "")} · ${money(d.amount)}`;
  const name = (d.name ?? d.display_name ?? d.title ?? d.lease_number ?? d.request_number ?? d.project_number ?? d.unit_number ?? d.version_name ?? d.account_number) as string | undefined;
  if (e.tableName === "budgets" && d.fiscal_year) return `FY${d.fiscal_year} · ${name ?? ""}`;
  return name ? String(name) : "record";
}

/** Change history from the audit log, with values formatted on the server. */
export function AuditList({ entries }: { entries: AuditEntry[] }) {
  if (!entries.length) return <p className="px-5 py-4 text-[13px] text-muted-foreground">No changes recorded yet. Changes made in the application appear here; the initial data load is not recorded.</p>;
  return (
    <ol className="divide-y divide-border/70">
      {entries.map((e) => (
        <li key={e.id} className="px-5 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-[13px] text-navy-900">
              <span className="font-medium">{TABLE_LABEL[e.tableName] ?? titleCase(e.tableName)}</span>{" "}
              <span className={e.action === "delete" ? "text-danger" : e.action === "insert" ? "text-success" : "text-navy-700"}>
                {e.action === "insert" ? "created" : e.action === "delete" ? "deleted" : "updated"}
              </span>{" "}
              <span className="text-navy-700">· {describe(e)}</span>
            </p>
            <p className="text-[12px] text-muted-foreground">
              {e.actorName ?? "System"} · <time dateTime={e.changedAt}>{e.changedAtLabel}</time>
            </p>
          </div>
          {e.changes.length ? (
            <ul className="mt-1 space-y-0.5 text-[12px] text-navy-700">
              {e.changes.slice(0, 8).map((c) => (
                <li key={c.field}>
                  <span className="text-muted-foreground">{titleCase(c.field)}:</span>{" "}
                  <span className="line-through decoration-navy-300">{c.from}</span> → <span className="font-medium">{c.to}</span>
                </li>
              ))}
              {e.changes.length > 8 ? <li className="text-muted-foreground">and {e.changes.length - 8} more fields</li> : null}
            </ul>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
