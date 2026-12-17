import { FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils";

/** Small pill marking content from the fictional sample organization. */
export function SampleDataBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border border-gold-500/50 bg-gold-100/70 px-2 py-0.5 text-[11px] font-medium text-gold-700",
        className,
      )}
      title="Fictional sample organization for demonstrations."
    >
      <FlaskConical className="size-3" aria-hidden />
      Fictional sample data
    </span>
  );
}

/**
 * Shown on every page while the active organization is the fictional sample
 * organization (organizations.is_sample), so demo figures are never mistaken
 * for real records. Real organizations never show it.
 */
export function SampleOrganizationBanner({ organizationName }: { organizationName: string }) {
  return (
    <div
      role="note"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-gold-500/40 bg-gold-100/50 px-4 py-2.5 text-[13px] text-navy-800"
    >
      <span className="inline-flex items-center gap-1.5 font-semibold text-gold-700">
        <FlaskConical className="size-4" aria-hidden />
        Fictional sample organization
      </span>
      <span className="text-navy-700">
        {organizationName} and every property, tenant, vendor and figure in it are invented for demonstrations. Records
        are stored in the database and can be edited, but they are not real.
      </span>
    </div>
  );
}
