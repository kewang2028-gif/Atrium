import { BRAND } from "@/lib/config/brand";
import { cn } from "@/lib/utils";

/** Placeholder logo: a geometric mark in brand gold on navy. */
export function BrandMark({ collapsed = false, className }: { collapsed?: boolean; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-white/14 to-white/4 ring-1 ring-white/15">
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
          <path d="M12 3 3 8.2v1.6h18V8.2L12 3Z" fill="#D5A65A" />
          <path d="M5.5 11.5h2.2v6.3H5.5zM10.9 11.5h2.2v6.3h-2.2zM16.3 11.5h2.2v6.3h-2.2z" fill="#E6ECF1" />
          <path d="M3 19.3h18V21H3z" fill="#D5A65A" />
        </svg>
      </div>
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[15px] font-semibold tracking-tight text-white">{BRAND.productName}</p>
          <p className="truncate text-[11px] text-navy-300">{BRAND.tagline}</p>
        </div>
      )}
    </div>
  );
}
