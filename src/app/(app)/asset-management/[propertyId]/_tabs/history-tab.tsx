import { AuditList } from "@/components/data/audit-list";
import { Section } from "@/components/layout/page-header";
import { loadAuditEntries } from "@/lib/data/assets";

export async function HistoryTab({ propertyId }: { propertyId: string }) {
  const entries = await loadAuditEntries({ propertyId, limit: 200 });
  return (
    <Section
      title="Change history"
      description="The 200 most recent changes to this property and its units, leases, actuals, budgets, capital projects and work orders"
    >
      <AuditList entries={entries} />
    </Section>
  );
}
