"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { CalendarOff, Landmark, MoreHorizontal, Pencil, Plus, RefreshCw, RotateCcw, Search, Settings2, Trash2, Truck } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { perfectDayAdminService } from "@/lib/api/services/perfect-day-admin.service";
import { useTaskTemplates } from "@/lib/hooks/use-perfect-day-admin";
import { cn } from "@/lib/utils";
import { TEMPLATE_CATEGORIES, type TaskTemplate } from "@/types/perfect-day-admin.types";
import { useErrorText } from "./use-error-text";

const ALL = "all";
const STATUS_FILTERS = ["all", "active", "inactive", "deleted"] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];
const SKELETON_ROWS = 6;
const COLUMN_COUNT = 6;

function statusOf(template: TaskTemplate): Exclude<StatusFilter, "all"> {
  if (template.deleted_at) return "deleted";
  return template.is_active ? "active" : "inactive";
}

export function TemplateList() {
  const t = useTranslations("perfectDayAdmin");
  const errorText = useErrorText();
  const router = useRouter();
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  const base = `/${locale}/dashboard/perfect-day`;

  const { data: templates, isLoading, error, reload } = useTaskTemplates();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string>(ALL);
  const [status, setStatus] = useState<StatusFilter>(ALL);
  const [toDelete, setToDelete] = useState<TaskTemplate | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (category !== ALL && tpl.category !== category) return false;
      if (status !== ALL && statusOf(tpl) !== status) return false;
      return q === "" || tpl.name.toLowerCase().includes(q) || tpl.slug.toLowerCase().includes(q);
    });
  }, [templates, search, category, status]);

  const hasFilters = search !== "" || category !== ALL || status !== ALL;
  const clearFilters = () => {
    setSearch("");
    setCategory(ALL);
    setStatus(ALL);
  };

  const restore = async (tpl: TaskTemplate) => {
    setBusyId(tpl.id);
    try {
      await perfectDayAdminService.restoreTemplate(tpl.id);
      toast.success(t("list.restored", { name: tpl.name }));
      reload();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    const target = toDelete;
    setBusyId(target.id);
    try {
      await perfectDayAdminService.deleteTemplate(target.id);
      toast.success(t("list.deleted", { name: target.name }));
      setToDelete(null);
      reload();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("list.title")} description={t("list.description")}>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" aria-label={t("list.moreMenu")}>
              <Settings2 className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => router.push(`${base}/busy-days`)}>
              <CalendarOff className="h-4 w-4" />
              {t("list.busyDaysLink")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => router.push(`${base}/cash-settings`)}>
              <Landmark className="h-4 w-4" />
              {t("list.cashSettingsLink")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => router.push(`${base}/supplier-schedules`)}>
              <Truck className="h-4 w-4" />
              {t("list.supplierSchedulesLink")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={reload}>
              <RefreshCw className="h-4 w-4" />
              {t("common.refresh")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button asChild>
          <Link href={`${base}/templates/new`}>
            <Plus className="h-4 w-4" />
            {t("list.new")}
          </Link>
        </Button>
      </PageHeader>

      {/* One flat row: search, the filters, the count. */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute start-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("list.searchPlaceholder")} className="ps-8" />
        </div>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-44" aria-label={t("list.categoryFilter")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t("list.allCategories")}</SelectItem>
            {TEMPLATE_CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {t(`category.${c}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(v) => setStatus(v as StatusFilter)}>
          <SelectTrigger className="w-40" aria-label={t("list.statusFilter")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {STATUS_FILTERS.map((s) => (
              <SelectItem key={s} value={s}>
                {t(`list.status.${s}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            {t("common.clearFilters")}
          </Button>
        )}
        {!isLoading && !error && (
          <span className="ms-auto text-sm text-muted-foreground">{t("list.count", { shown: visible.length, total: templates.length })}</span>
        )}
      </div>

      {error ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center">
          <p className="text-sm text-destructive">{errorText(error)}</p>
          <Button variant="outline" size="sm" onClick={reload}>
            <RefreshCw className="h-4 w-4" />
            {t("common.retry")}
          </Button>
        </div>
      ) : (
        <div className="max-h-[70vh] overflow-auto rounded-md border [&_[data-slot=table-container]]:overflow-visible">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="sticky top-0 z-10 bg-background">{t("list.columns.name")}</TableHead>
                <TableHead className="sticky top-0 z-10 hidden bg-background sm:table-cell">{t("list.columns.category")}</TableHead>
                <TableHead className="sticky top-0 z-10 bg-background text-end">{t("list.columns.steps")}</TableHead>
                <TableHead className="sticky top-0 z-10 bg-background text-end">{t("list.columns.stores")}</TableHead>
                <TableHead className="sticky top-0 z-10 hidden bg-background md:table-cell">{t("list.columns.status")}</TableHead>
                <TableHead className="sticky top-0 z-10 w-12 bg-background" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading &&
                Array.from({ length: SKELETON_ROWS }).map((_, i) => (
                  <TableRow key={i}>
                    {Array.from({ length: COLUMN_COUNT }).map((__, j) => (
                      <TableCell key={j}>
                        <Skeleton className="h-4 w-full max-w-32" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              {!isLoading &&
                visible.map((tpl) => {
                  const s = statusOf(tpl);
                  return (
                    <TableRow
                      key={tpl.id}
                      className={cn(s !== "deleted" && "cursor-pointer", s === "deleted" && "opacity-60")}
                      onClick={() => s !== "deleted" && router.push(`${base}/templates/${tpl.id}`)}
                    >
                      <TableCell>
                        <div className="font-medium">{tpl.name}</div>
                        <div className="text-xs text-muted-foreground">{tpl.slug}</div>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Badge variant="outline">{t(`category.${tpl.category}`)}</Badge>
                      </TableCell>
                      <TableCell className="text-end tabular-nums">{tpl.steps_count ?? t("common.none")}</TableCell>
                      <TableCell className="text-end tabular-nums">{tpl.stores_count ?? t("common.none")}</TableCell>
                      <TableCell className="hidden md:table-cell">
                        <Badge variant={s === "active" ? "default" : "secondary"}>{t(`list.status.${s}`)}</Badge>
                      </TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8" disabled={busyId === tpl.id} aria-label={t("common.actions")}>
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {s === "deleted" ? (
                              <DropdownMenuItem onClick={() => void restore(tpl)}>
                                <RotateCcw className="h-4 w-4" />
                                {t("list.restore")}
                              </DropdownMenuItem>
                            ) : (
                              <>
                                <DropdownMenuItem onClick={() => router.push(`${base}/templates/${tpl.id}`)}>
                                  <Pencil className="h-4 w-4" />
                                  {t("common.edit")}
                                </DropdownMenuItem>
                                <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setToDelete(tpl)}>
                                  <Trash2 className="h-4 w-4" />
                                  {t("common.delete")}
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  );
                })}
              {!isLoading && visible.length === 0 && (
                <TableRow>
                  <TableCell colSpan={COLUMN_COUNT} className="py-16 text-center text-sm text-muted-foreground">
                    {hasFilters ? t("list.emptyFiltered") : t("list.empty")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("list.deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("list.deleteBody", { name: toDelete?.name ?? "" })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmDelete()}>{t("common.delete")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
