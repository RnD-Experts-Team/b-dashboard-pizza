"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { History } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatDateOnly } from "@/lib/utils/date-display";
import type { EquipmentUnitRow } from "@/types/maintenance-system";
import { EmptyState } from "./states";

/** What was in the store: when, and where it went. */
export function PastEquipmentTab({
  rows,
  unitHref,
  storeLabel,
}: {
  rows: EquipmentUnitRow[];
  unitHref: (unitId: number) => string;
  storeLabel: (storeNumber: string) => string;
}) {
  const t = useTranslations("maintenanceSystem.storeProfile");
  const router = useRouter();

  if (rows.length === 0) return <EmptyState icon={History}>{t("noPast")}</EmptyState>;

  const from = (r: EquipmentUnitRow) => (r.stay?.fromDate ? formatDateOnly(r.stay.fromDate) : t("beforeRecords"));
  const to = (r: EquipmentUnitRow) => (r.stay?.toDate ? formatDateOnly(r.stay.toDate) : "—");
  const what = (r: EquipmentUnitRow) => (r.stay?.movedTo ? t("movedTo", { store: storeLabel(r.stay.movedTo) }) : t("replaced"));

  return (
    <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
      <table className="w-full min-w-[36rem] text-sm">
        <thead className="border-b bg-muted/40">
          <tr>
            {(["columnName", "columnType", "columnFrom", "columnTo", "columnWhat"] as const).map((key) => (
              <th key={key} scope="col" className="px-4 py-3 text-start font-medium text-muted-foreground">{t(key)}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => (
            <tr key={`${r.id}-${r.stay?.toDate}`} onClick={() => router.push(unitHref(r.id))} className="cursor-pointer transition-colors hover:bg-muted/30">
              <td className="px-4 py-3">
                <Link href={unitHref(r.id)} onClick={(e) => e.stopPropagation()} className="font-medium hover:text-primary hover:underline">
                  {r.name}
                </Link>
              </td>
              <td className="px-4 py-3 text-muted-foreground">{r.type.name}</td>
              <td className="whitespace-nowrap px-4 py-3">{from(r)}</td>
              <td className="whitespace-nowrap px-4 py-3">{to(r)}</td>
              <td className="px-4 py-3">{what(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
