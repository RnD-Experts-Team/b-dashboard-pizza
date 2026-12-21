"use client";

import { useMemo, useState } from "react";
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Search,
  Users,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { V1Empty, V1_TBL, V1_TD, V1_TH, V1_NUM } from "@/components/dashboard-v1/v1-ui";
import { RatingStars, formatRatingAverage } from "@/components/shared/rating-stars";
import { cn } from "@/lib/utils";
import type { EmployeeReportEmployee } from "@/types/employee-report.types";
import type { EmployeeRatingSummary } from "@/types/ratings.types";
import { LaborCard } from "./labor-chart";
import { DASH, fmtNumber } from "./labor-format";
import { NEUTRAL_BADGE } from "./labor-badges";
import { useTableSort } from "./use-table-sort";

type SortKey = "name" | "active" | "average" | "count";

/** An employee of the roster with their rating summary for the week, when they have one. */
interface RosterRow {
  employee: EmployeeReportEmployee;
  rating: EmployeeRatingSummary | undefined;
}

const ALL = "__all__";
const PAGE_SIZE = 25;

function SortHeader({
  label,
  sortKey,
  activeKey,
  onSort,
  numeric,
}: {
  label: string;
  sortKey: SortKey;
  activeKey: SortKey;
  onSort: (k: SortKey) => void;
  numeric?: boolean;
}) {
  return (
    <th className={cn(V1_TH, numeric && "text-end")}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          "inline-flex items-center gap-0.5 hover:text-foreground",
          activeKey === sortKey && "text-foreground",
        )}
      >
        {label}
        <ArrowUpDown className="h-2.5 w-2.5" />
      </button>
    </th>
  );
}

function PageButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <Button variant="outline" size="icon" className="h-6 w-6" onClick={onClick} disabled={disabled}>
      <span className="sr-only">{label}</span>
      {children}
    </Button>
  );
}

function RosterTableRow({ row }: { row: RosterRow }) {
  const t = useTranslations("shiftRatings.labor.roster");
  const { employee, rating } = row;

  return (
    <tr>
      <td className={cn(V1_TD, "font-medium")}>
        <span className="block truncate">{employee.name}</span>
      </td>
      <td className={V1_TD}>
        <Badge className={cn("h-4 px-1 text-[9px] capitalize", NEUTRAL_BADGE)}>
          {employee.active ? t("active") : t("inactive")}
        </Badge>
      </td>
      <td className={V1_TD}>
        {rating?.average == null ? (
          DASH
        ) : (
          <span className="inline-flex items-center gap-1.5">
            <RatingStars value={rating.average} size="sm" />
            <span className="font-semibold tabular-nums">{formatRatingAverage(rating.average)}</span>
          </span>
        )}
      </td>
      <td className={cn(V1_TD, V1_NUM)}>{rating ? fmtNumber(rating.count) : DASH}</td>
    </tr>
  );
}

/** Every employee on the roster with their average shift rating for the week (— when not rated). */
export function EmployeeReportRoster({
  employees,
  ratings,
}: {
  employees: EmployeeReportEmployee[];
  ratings: EmployeeRatingSummary[];
}) {
  const t = useTranslations("shiftRatings.labor.roster");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<string>(ALL);
  const [page, setPage] = useState(1);

  const rows = useMemo<RosterRow[]>(() => {
    const byEmployee = new Map(ratings.map((r) => [r.employee_id, r]));
    const q = query.trim().toLowerCase();
    return employees
      .filter((e) => !q || e.name.toLowerCase().includes(q))
      .filter((e) => status === ALL || (status === "active") === e.active)
      .map((employee) => ({ employee, rating: byEmployee.get(employee.employee_id) }));
  }, [employees, ratings, query, status]);

  const { sorted, sortKey, toggleSort } = useTableSort<RosterRow, SortKey>(
    rows,
    {
      name: (r) => r.employee.name,
      active: (r) => (r.employee.active ? 1 : 0),
      average: (r) => r.rating?.average,
      count: (r) => r.rating?.count,
    },
    "name",
    "asc",
  );

  // Client-side pagination — this endpoint returns the full roster in one response.
  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const firstRow = (currentPage - 1) * PAGE_SIZE;
  const paginated = sorted.slice(firstRow, firstRow + PAGE_SIZE);

  return (
    <LaborCard
      title={t("title")}
      icon={Users}
      action={
        employees.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Select
              value={status}
              onValueChange={(v) => {
                setStatus(v);
                setPage(1);
              }}
            >
              <SelectTrigger size="sm" className="w-[130px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value={ALL}>{t("allStatuses")}</SelectItem>
                <SelectItem value="active">{t("active")}</SelectItem>
                <SelectItem value="inactive">{t("inactive")}</SelectItem>
              </SelectContent>
            </Select>
            <div className="relative">
              <Search className="absolute start-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                placeholder={t("search")}
                className="h-7 w-40 ps-7 text-xs"
              />
            </div>
          </div>
        ) : undefined
      }
    >
      {employees.length === 0 ? (
        <V1Empty icon={Users}>{t("empty")}</V1Empty>
      ) : sorted.length === 0 ? (
        <p className="py-4 text-center text-[11px] text-muted-foreground">{t("noMatch")}</p>
      ) : (
        <div className="overflow-x-auto contain-layout rounded-md border border-border/50">
          <table className={cn(V1_TBL, "min-w-[420px]")}>
            <thead>
              <tr>
                <SortHeader label={t("employee")} sortKey="name" activeKey={sortKey} onSort={toggleSort} />
                <SortHeader label={t("status")} sortKey="active" activeKey={sortKey} onSort={toggleSort} />
                <SortHeader label={t("average")} sortKey="average" activeKey={sortKey} onSort={toggleSort} />
                <SortHeader label={t("ratings")} sortKey="count" activeKey={sortKey} onSort={toggleSort} numeric />
              </tr>
            </thead>
            <tbody>
              {paginated.map((row) => (
                <RosterTableRow key={row.employee.employee_id} row={row} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {sorted.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[10px] text-muted-foreground">
            {t("showing", { from: firstRow + 1, to: Math.min(firstRow + PAGE_SIZE, sorted.length), total: sorted.length })}
          </p>

          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              <span className="me-1 text-[10px] text-muted-foreground">{t("page", { page: currentPage, pages: totalPages })}</span>
              <PageButton label={t("firstPage")} onClick={() => setPage(1)} disabled={currentPage <= 1}>
                <ChevronsLeft className="h-3 w-3 rtl:rotate-180" />
              </PageButton>
              <PageButton label={t("previousPage")} onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={currentPage <= 1}>
                <ChevronLeft className="h-3 w-3 rtl:rotate-180" />
              </PageButton>
              <PageButton label={t("nextPage")} onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={currentPage >= totalPages}>
                <ChevronRight className="h-3 w-3 rtl:rotate-180" />
              </PageButton>
              <PageButton label={t("lastPage")} onClick={() => setPage(totalPages)} disabled={currentPage >= totalPages}>
                <ChevronsRight className="h-3 w-3 rtl:rotate-180" />
              </PageButton>
            </div>
          )}
        </div>
      )}
    </LaborCard>
  );
}
