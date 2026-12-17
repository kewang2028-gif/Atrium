import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Section header inside a page. The page title (h1) lives in the top bar;
 * this carries the description and the contextual action toolbar.
 */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: ReactNode;
  title?: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-end justify-between gap-4", className)}>
      <div className="min-w-0 space-y-1">
        {eyebrow ? <div className="flex flex-wrap items-center gap-2">{eyebrow}</div> : null}
        {title ? <h2 className="text-[22px] leading-tight font-semibold tracking-tight text-navy-900">{title}</h2> : null}
        {description ? <p className="max-w-3xl text-[13.5px] text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? (
        <div role="toolbar" aria-label="Page actions" className="glass flex flex-wrap items-center gap-1.5 rounded-xl p-1.5">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

/** Solid content section with a title row; for tables and lists. */
export function Section({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("surface overflow-hidden", className)} aria-label={title}>
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-[15px] font-semibold text-navy-900">{title}</h2>
          {description ? <p className="text-[12px] text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </header>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}
