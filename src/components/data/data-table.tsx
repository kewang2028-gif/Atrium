"use client";

import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, SearchX } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { EmptyState } from "@/components/feedback/states";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

export interface Column<T> {
  key: string;
  header: string;
  /** Rendered cell. Defaults to String(sortValue). */
  cell?: (row: T) => ReactNode;
  /** Value used for sorting; omit to make the column unsortable. */
  sortValue?: (row: T) => string | number | null;
  align?: "left" | "right" | "center";
  className?: string;
  headerClassName?: string;
  /** Hide below this breakpoint to keep tables readable on small screens. */
  hideBelow?: "sm" | "md" | "lg" | "xl";
  /** Footer content (e.g. totals). */
  footer?: ReactNode;
}

/**
 * Columns hide by the table's own width (container queries), not the window's:
 * the sidebar and page padding take ~290px, so a 1024px window leaves the
 * table ~730px. Thresholds: sm 576px, md 768px, lg 896px, xl 1024px of table.
 */
const HIDE: Record<NonNullable<Column<unknown>["hideBelow"]>, string> = {
  sm: "hidden @xl:table-cell",
  md: "hidden @3xl:table-cell",
  lg: "hidden @4xl:table-cell",
  xl: "hidden @5xl:table-cell",
};

/** Server-driven sorting and paging: `rows` is already the requested page. */
export interface ManualPaging {
  sort: { key: string; direction: "asc" | "desc" };
  onSort: (sort: { key: string; direction: "asc" | "desc" }) => void;
  /** 1-based. */
  page: number;
  pageCount: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
  /** A navigation is in flight: the rows are dimmed until it lands. */
  pending?: boolean;
}

/**
 * Generic sortable and paginated table on a solid surface. By default it
 * sorts and pages the rows it is given; with `manual`, the server does both
 * and the table only renders the page. Column definitions contain render
 * functions, so declare them in a client component and pass plain row data
 * from the server.
 */
export function DataTable<T>({
  columns,
  rows,
  getRowId,
  initialSort,
  pageSize = 25,
  onRowClick,
  emptyTitle = "No records",
  emptyDescription,
  caption,
  dense = false,
  className,
  manual,
}: {
  columns: Column<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  initialSort?: { key: string; direction: "asc" | "desc" };
  pageSize?: number;
  onRowClick?: (row: T) => void;
  emptyTitle?: string;
  emptyDescription?: string;
  caption?: string;
  dense?: boolean;
  className?: string;
  manual?: ManualPaging;
}) {
  const [localSort, setLocalSort] = useState(initialSort ?? null);
  const [localPage, setLocalPage] = useState(0);
  const sort = manual ? manual.sort : localSort;

  const sorted = useMemo(() => {
    if (manual || !sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const get = col.sortValue;
    const dir = sort.direction === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const va = get(a);
      const vb = get(b);
      if (va === vb) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      return (va < vb ? -1 : 1) * dir;
    });
  }, [rows, columns, sort, manual]);

  const size = manual ? manual.pageSize : pageSize;
  const total = manual ? manual.total : sorted.length;
  const pageCount = manual ? manual.pageCount : Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = manual ? manual.page - 1 : Math.min(localPage, pageCount - 1);
  const visible = manual ? rows : sorted.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const hasFooter = columns.some((c) => c.footer !== undefined);
  const setPage = (zeroBased: number) => (manual ? manual.onPage(zeroBased + 1) : setLocalPage(zeroBased));

  function toggleSort(key: string) {
    if (manual) {
      // Server sorts always have a direction: desc -> asc -> desc.
      manual.onSort({ key, direction: manual.sort.key === key && manual.sort.direction === "desc" ? "asc" : "desc" });
      return;
    }
    setLocalPage(0);
    setLocalSort((prev) => {
      if (!prev || prev.key !== key) return { key, direction: "desc" };
      if (prev.direction === "desc") return { key, direction: "asc" };
      return null;
    });
  }

  const alignClass = (align?: Column<T>["align"]) =>
    align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left";

  return (
    <div className={cn("@container overflow-hidden", className)} aria-busy={manual?.pending || undefined}>
      <Table className={cn(manual?.pending && "opacity-60 transition-opacity")}>
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <TableHeader className="bg-navy-50/70">
          <TableRow className="hover:bg-transparent">
            {columns.map((col) => {
              const active = sort?.key === col.key;
              const ariaSort = active ? (sort.direction === "asc" ? "ascending" : "descending") : undefined;
              return (
                <TableHead
                  key={col.key}
                  aria-sort={ariaSort}
                  className={cn(
                    "h-9 text-[11px] font-semibold tracking-wide text-navy-600 uppercase",
                    alignClass(col.align),
                    col.hideBelow && HIDE[col.hideBelow],
                    col.headerClassName,
                  )}
                >
                  {col.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-sm uppercase hover:text-navy-900 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                        col.align === "right" && "flex-row-reverse",
                        active && "text-navy-900",
                      )}
                    >
                      {col.header}
                      {active ? (
                        sort.direction === "asc" ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />
                      ) : (
                        <ChevronsUpDown className="size-3 opacity-40" aria-hidden />
                      )}
                    </button>
                  ) : (
                    col.header
                  )}
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={columns.length} className="p-0">
                <EmptyState icon={SearchX} title={emptyTitle} description={emptyDescription} />
              </TableCell>
            </TableRow>
          ) : (
            visible.map((row) => (
              <TableRow
                key={getRowId(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                onKeyDown={
                  onRowClick
                    ? (e) => {
                        if (e.key === "Enter") onRowClick(row);
                      }
                    : undefined
                }
                tabIndex={onRowClick ? 0 : undefined}
                className={cn(onRowClick && "cursor-pointer focus-visible:bg-navy-50 focus-visible:outline-none")}
              >
                {columns.map((col) => (
                  <TableCell
                    key={col.key}
                    className={cn(
                      "tabular text-[13px] text-navy-900",
                      dense ? "py-1.5" : "py-2.5",
                      alignClass(col.align),
                      col.hideBelow && HIDE[col.hideBelow],
                      col.className,
                    )}
                  >
                    {col.cell ? col.cell(row) : String(col.sortValue?.(row) ?? "")}
                  </TableCell>
                ))}
              </TableRow>
            ))
          )}
        </TableBody>
        {hasFooter && visible.length > 0 ? (
          <TableFooter className="bg-navy-50/60">
            <TableRow className="hover:bg-transparent">
              {columns.map((col) => (
                <TableCell
                  key={col.key}
                  className={cn("tabular py-2.5 text-[13px] font-semibold text-navy-900", alignClass(col.align), col.hideBelow && HIDE[col.hideBelow])}
                >
                  {col.footer}
                </TableCell>
              ))}
            </TableRow>
          </TableFooter>
        ) : null}
      </Table>
      {total > size ? (
        <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-2 text-[12px] text-muted-foreground">
          <span className="tabular" aria-live="polite">
            {safePage * size + 1}–{Math.min(total, (safePage + 1) * size)} of {total.toLocaleString("en-US")}
          </span>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon-sm" onClick={() => setPage(safePage - 1)} disabled={safePage === 0} aria-label="Previous page">
              <ChevronLeft />
            </Button>
            <span className="tabular px-1">
              Page {safePage + 1} of {pageCount}
            </span>
            <Button variant="ghost" size="icon-sm" onClick={() => setPage(safePage + 1)} disabled={safePage >= pageCount - 1} aria-label="Next page">
              <ChevronRight />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
