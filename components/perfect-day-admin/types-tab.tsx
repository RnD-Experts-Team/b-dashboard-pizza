"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { RoleCatalog } from "@/lib/hooks/use-perfect-day-admin";
import { PERMISSION } from "@/lib/perfect-day/constants";
import { emptyReportType, moveItem, type ReportTypeForm } from "./model";
import { RoleChipsPicker } from "./role-chips-picker";
import { RolePermissionNote } from "./role-permission-note";

const APPROVER_PERMISSIONS = [PERMISSION.approveReports, PERMISSION.dataEntry];
const HEAD_CLASS = "px-2 py-1 text-start text-[11px] font-semibold text-muted-foreground";
const CELL_CLASS = "px-2 py-1.5 align-middle";

interface Props {
  types: ReportTypeForm[];
  onChange: (types: ReportTypeForm[]) => void;
  catalog: RoleCatalog;
}

export function TypesTab({ types, onChange, catalog }: Props) {
  const t = useTranslations("perfectDayAdmin");

  // Roles already used by a type stay selectable even if the roles list does not return them.
  const roleNames = useMemo(() => [...new Set([...catalog.names, ...types.flatMap((r) => r.approval_roles)])], [catalog.names, types]);

  const approvalRoles = useMemo(() => [...new Set(types.flatMap((r) => r.approval_roles))], [types]);

  const update = (index: number, partial: Partial<ReportTypeForm>) => {
    onChange(types.map((r, i) => (i === index ? { ...r, ...partial } : r)));
  };

  const remove = (index: number) => {
    const type = types[index];
    // A used type is history: it can only be turned off.
    if (type.used_count > 0) {
      toast.error(t("types.usedBy", { n: type.used_count }));
      return;
    }
    onChange(types.filter((_, i) => i !== index));
  };

  return (
    <section className="space-y-2 rounded-xl border bg-card px-3.5 pb-3 pt-1.5" aria-labelledby="pd-types-title">
      <h2 id="pd-types-title" className="py-1.5 font-heading text-sm font-semibold">
        {t("types.title")}
      </h2>
      <p className="text-xs text-muted-foreground">{t("types.intro")}</p>

      {types.length === 0 ? (
        <p className="rounded-lg border border-dashed py-6 text-center text-xs text-muted-foreground">{t("types.empty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-separate border-spacing-0 text-xs">
            <thead>
              <tr>
                <th scope="col" className={`${HEAD_CLASS} w-[38%] border-b`}>
                  {t("types.type")}
                </th>
                <th scope="col" className={`${HEAD_CLASS} w-[50%] border-b`}>
                  {t("types.needsOk")}
                </th>
                <th scope="col" className={`${HEAD_CLASS} w-[12%] border-b`}>
                  {t("types.active")}
                </th>
                <th scope="col" className={`${HEAD_CLASS} w-8 border-b`}>
                  <span className="sr-only">{t("types.menu")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {types.map((type, index) => (
                <tr key={type.key} className="[&:not(:last-child)>td]:border-b">
                  <td className={CELL_CLASS}>
                    <Input
                      value={type.label}
                      placeholder={t("types.labelPlaceholder")}
                      aria-label={t("types.type")}
                      className="h-7 text-[13px] md:text-[13px]"
                      onChange={(e) => update(index, { label: e.target.value })}
                    />
                  </td>
                  <td className={CELL_CLASS}>
                    <RoleChipsPicker
                      roles={type.approval_roles}
                      options={roleNames}
                      loading={catalog.isLoading}
                      title={t("types.needsOk")}
                      triggerLabel={type.approval_roles.length === 0 ? t("types.addApprover") : t("types.changeApprover")}
                      emptyText={t("types.noOne")}
                      noneChosenText={t("types.noOkNeeded")}
                      onChange={(roles) => update(index, { approval_roles: roles })}
                    />
                  </td>
                  <td className={CELL_CLASS}>
                    <Checkbox checked={type.is_active} onCheckedChange={(v) => update(index, { is_active: v === true })} aria-label={t("types.active")} />
                  </td>
                  <td className={CELL_CLASS}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button type="button" variant="ghost" size="icon" className="size-7" aria-label={t("types.menu")}>
                          <MoreHorizontal className="size-4" aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem disabled={index === 0} onClick={() => onChange(moveItem(types, index, -1))}>
                          <ArrowUp className="size-4" aria-hidden="true" />
                          {t("types.moveUp")}
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={index === types.length - 1} onClick={() => onChange(moveItem(types, index, 1))}>
                          <ArrowDown className="size-4" aria-hidden="true" />
                          {t("types.moveDown")}
                        </DropdownMenuItem>
                        <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => remove(index)}>
                          <Trash2 className="size-4" aria-hidden="true" />
                          {t("types.remove")}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="pt-2 text-xs text-muted-foreground">{t("types.anyOneDecides")}</p>
        </div>
      )}

      <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => onChange([...types, emptyReportType()])}>
        <Plus className="size-3.5" aria-hidden="true" />
        {t("types.add")}
      </Button>

      <RolePermissionNote roles={approvalRoles} anyOf={APPROVER_PERMISSIONS} catalog={catalog} messageKey="types.approverWarning" />
    </section>
  );
}
