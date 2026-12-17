import { Construction, PiggyBank, Receipt, TriangleAlert } from "lucide-react";
import { KpiCard } from "@/components/data/kpi-card";
import { EmptyState } from "@/components/feedback/states";
import { Section } from "@/components/layout/page-header";
import { getPropertyCapex } from "@/lib/data/assets";
import { todayIso } from "@/lib/data/db";
import { formatCurrency } from "@/lib/format";
import { CapexProjectsTable, ProjectFormDialog } from "../../_components/capex-forms";

export async function CapexTab({ propertyId }: { propertyId: string }) {
  const [data, today] = await Promise.all([getPropertyCapex(propertyId), todayIso()]);
  const t = data.totals;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Approved budget" icon={PiggyBank} value={formatCurrency(t.approved, { compact: true })} caption="Excludes cancelled projects" />
        <KpiCard label="Actual spend" icon={Receipt} value={formatCurrency(t.spent, { compact: true })} caption="Sum of recorded project costs" />
        <KpiCard label="Remaining" icon={Construction} value={formatCurrency(t.remaining, { compact: true })} caption="Approved budget − actual spend" />
        <KpiCard label="Over budget" icon={TriangleAlert} value={String(t.overBudget)} caption={t.overBudget === 1 ? "project has spent more than approved" : "projects have spent more than approved"} />
      </div>
      <Section
        title="Capital projects"
        description="Capital expenditures, tenant improvements and leasing commissions. These sit below NOI."
        actions={<ProjectFormDialog propertyId={propertyId} />}
      >
        {data.projects.length ? (
          <CapexProjectsTable propertyId={propertyId} projects={data.projects} vendors={data.vendors} today={today} />
        ) : (
          <EmptyState title="No capital projects" description="Create a project to track its approved budget and the costs recorded against it." />
        )}
      </Section>
    </div>
  );
}
