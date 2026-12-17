import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/feedback/states";
import { PageHeader } from "@/components/layout/page-header";
import { getAssetDirectory, loadMembers } from "@/lib/data/assets";
import { AssetDirectory } from "./_components/asset-directory";
import { PropertyFormDialog } from "./_components/property-form";

export const metadata: Metadata = { title: "Asset Management" };

export default function AssetManagementPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Directory />
    </Suspense>
  );
}

async function Directory() {
  const [{ rows, portfolios, canViewFinancials, canWrite }, members] = await Promise.all([getAssetDirectory(), loadMembers()]);
  return (
    <div className="space-y-5">
      <PageHeader
        description="Every property in the organization. Open a property for its financial performance, budgets, capital projects and asset-class metrics."
        actions={canWrite ? <PropertyFormDialog portfolios={portfolios.map((p) => ({ id: p.id, name: p.name }))} managers={members} /> : undefined}
      />
      <AssetDirectory rows={rows} portfolios={portfolios.map((p) => ({ id: p.id, name: p.name }))} canViewFinancials={canViewFinancials} />
    </div>
  );
}
