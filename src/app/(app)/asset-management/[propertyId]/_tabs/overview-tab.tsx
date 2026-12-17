import { Section } from "@/components/layout/page-header";
import { loadPortfolios } from "@/lib/data/core";
import { loadMembers, type PropertyHeader } from "@/lib/data/assets";
import { formatCurrency, formatDate, formatNumber, formatPercent, formatSF, titleCase } from "@/lib/format";
import { PropertyFormDialog } from "../../_components/property-form";

export async function OverviewTab({ header }: { header: PropertyHeader }) {
  const p = header.property;
  const [portfolios, members] = await Promise.all([loadPortfolios(), loadMembers()]);
  const o = header.occupancy;
  const details: Array<[string, React.ReactNode]> = [
    ["Name", p.name],
    ["Code", p.code],
    ["Address", <>{p.addressLine1}{p.addressLine2 ? `, ${p.addressLine2}` : ""}<br />{p.city}, {p.stateRegion} {p.postalCode}</>],
    ["Market", [p.market, p.submarket].filter(Boolean).join(" · ") || "—"],
    ["Asset class", titleCase(p.assetClass)],
    ["Status", titleCase(p.status)],
    ["Business plan", titleCase(p.businessPlan)],
    ["Portfolio", p.portfolioName ?? "Not in a portfolio"],
    ["Property manager", p.propertyManagerName ?? "Unassigned"],
    ["Year built", p.yearBuilt ?? "—"],
  ];
  const ownership: Array<[string, React.ReactNode]> = [
    ["Ownership entity", p.ownershipEntity ?? "—"],
    ["Ownership interest", formatPercent(p.ownershipPct / 100, p.ownershipPct % 1 ? 2 : 0)],
    ["Acquisition date", formatDate(p.acquisitionDate)],
    ["Acquisition price", formatCurrency(p.acquisitionPrice)],
    ["Current valuation", p.currentValuation === null ? "—" : <>{formatCurrency(p.currentValuation)} <span className="text-muted-foreground">as of {formatDate(p.valuationDate)}</span></>],
    ["Debt balance", formatCurrency(p.debtBalance)],
    ["Equity value", p.currentValuation === null ? "—" : formatCurrency(p.currentValuation - p.debtBalance)],
  ];
  // Occupancy comes from lease records; currentLeases is null when the role cannot read them.
  const noLeases = header.currentLeases === null;
  const size: Array<[string, React.ReactNode]> = [
    ["Units / suites on record", formatNumber(o.units)],
    ["Rentable SF on record", formatSF(o.rentableSf)],
    [o.basis === "units" ? "Occupied units" : "Occupied SF", noLeases ? "Not permitted" : o.basis === "units" ? `${formatNumber(o.occupied)} of ${formatNumber(o.total)}` : `${formatSF(o.occupied)} of ${formatSF(o.total)}`],
    ["Physical occupancy", noLeases ? "Not permitted" : <>{formatPercent(o.physical)} <span className="text-muted-foreground">({o.basis === "units" ? "unit" : "SF"} basis, from leases covering today)</span></>],
    ["Current leases", header.currentLeases === null ? "Not permitted" : formatNumber(header.currentLeases)],
    ["Annualized contract rent", header.annualContractRent === null ? "Not permitted" : formatCurrency(header.annualContractRent)],
    ["Open work orders", header.openWorkOrders === null ? "Not permitted" : formatNumber(header.openWorkOrders)],
  ];
  const mismatch =
    (p.assetClass === "multifamily" && p.unitCount !== null && o.units > 0 && p.unitCount !== o.units) ||
    (p.assetClass !== "multifamily" && p.rentableSf !== null && o.rentableSf > 0 && Math.abs(p.rentableSf - o.rentableSf) > 1);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <Section
        title="Property details"
        className="lg:col-span-2"
        actions={
          <PropertyFormDialog
            property={{ ...p }}
            portfolios={portfolios.map((x) => ({ id: x.id, name: x.name }))}
            managers={members}
          />
        }
      >
        <DefinitionGrid items={details} />
        <div className="border-t border-border px-5 py-4">
          <h3 className="mb-1 text-[12px] font-semibold text-navy-700">Description</h3>
          <p className="max-w-prose text-[13px] whitespace-pre-line text-navy-800">{p.description ?? <span className="text-muted-foreground">No description recorded.</span>}</p>
        </div>
      </Section>
      <div className="space-y-4">
        <Section title="Ownership & acquisition"><DefinitionGrid items={ownership} single /></Section>
        <Section title="Size & occupancy">
          <DefinitionGrid items={size} single />
          {mismatch ? (
            <p className="border-t border-border px-5 py-2.5 text-[12px] text-warning">
              The {p.assetClass === "multifamily" ? `unit count on the property (${formatNumber(p.unitCount)})` : `rentable SF on the property (${formatSF(p.rentableSf)})`} differs from the units and suites on record. Occupancy uses the units and suites on record.
            </p>
          ) : null}
        </Section>
      </div>
    </div>
  );
}

function DefinitionGrid({ items, single = false }: { items: Array<[string, React.ReactNode]>; single?: boolean }) {
  return (
    <dl className={single ? "divide-y divide-border/70" : "grid grid-cols-1 sm:grid-cols-2"}>
      {items.map(([k, v]) => (
        <div key={k} className={single ? "flex justify-between gap-4 px-5 py-2.5" : "border-b border-border/70 px-5 py-2.5"}>
          <dt className="text-[12px] text-muted-foreground">{k}</dt>
          <dd className={single ? "text-right text-[13px] text-navy-900" : "text-[13px] text-navy-900"}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
