"use client";

import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ImageIcon, Plus, Search, Wrench } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LocalTimestamp } from "@/components/maintenance-tickets/local-timestamp";
import type { EquipmentUnitRow } from "@/types/maintenance-system";
import { EmptyState, EquipmentStatusChip } from "./states";

const DAY = "MMM d, yyyy";

function Thumb({ url }: { url: string | null }) {
  if (!url) {
    return (
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border bg-muted/40">
        <ImageIcon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- upload URLs from the API, any host
  return <img src={url} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-md border object-cover" />;
}

/** What is in the store now, grouped by equipment group. */
export function EquipmentTab({
  rows,
  unitHref,
  onAdd,
}: {
  rows: EquipmentUnitRow[];
  unitHref: (unitId: number) => string;
  /** Absent for a viewer who cannot add. */
  onAdd?: () => void;
}) {
  const t = useTranslations("maintenanceSystem.storeProfile");
  const router = useRouter();
  const [search, setSearch] = useState("");

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const found = q
      ? rows.filter((r) =>
          [r.name, r.type.name, r.group.name, r.manufacturer, r.modelNumber, r.serialNumber, r.locationInStore]
            .filter(Boolean)
            .some((v) => (v as string).toLowerCase().includes(q)),
        )
      : rows;
    // The server's order is group then type order: keep it.
    const byGroup = new Map<number, { name: string; rows: EquipmentUnitRow[] }>();
    for (const row of found) {
      const group = byGroup.get(row.group.id) ?? { name: row.group.name, rows: [] };
      group.rows.push(row);
      byGroup.set(row.group.id, group);
    }
    return [...byGroup.entries()];
  }, [rows, search]);

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={Wrench}
        action={onAdd && <Button onClick={onAdd}><Plus className="me-2 h-4 w-4" aria-hidden="true" />{t("addEquipment")}</Button>}
      >
        {t("noEquipment")}
      </EmptyState>
    );
  }

  const issues = (r: EquipmentUnitRow) =>
    r.issuesCount === 0 ? t("noIssues") : t("issueCounts", { count: r.issuesCount, open: r.openIssuesCount });
  const maker = (r: EquipmentUnitRow) => [r.manufacturer, r.modelNumber].filter(Boolean).join(" ") || "—";
  const last = (r: EquipmentUnitRow) =>
    r.lastIssue ? (
      <>
        <span className="block">{r.lastIssue.title}</span>
        <LocalTimestamp iso={r.lastIssue.reportedAt} pattern={DAY} showZone={false} className="text-xs text-muted-foreground" />
      </>
    ) : (
      "—"
    );

  return (
    <div className="space-y-4">
      <div className="relative max-w-xs" role="search">
        <Search className="pointer-events-none absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("searchEquipment")}
          aria-label={t("searchEquipment")}
          className="ps-8"
        />
      </div>

      {groups.length === 0 && <p className="text-sm text-muted-foreground">{t("noMatch")}</p>}

      {groups.length > 0 && (
        <>
          <div className="hidden overflow-x-auto rounded-xl border bg-card shadow-sm lg:block">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40">
                <tr>
                  {(["columnName", "columnType", "columnMaker", "columnLocation", "columnStatus", "columnIssues", "columnLastIssue"] as const).map((key) => (
                    <th key={key} scope="col" className="px-4 py-3 text-start font-medium text-muted-foreground">{t(key)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {groups.map(([id, group]) => (
                  <Fragment key={id}>
                    <tr className="bg-muted/60">
                      <th colSpan={7} scope="colgroup" className="px-4 py-1.5 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        {group.name}
                      </th>
                    </tr>
                    {group.rows.map((r) => (
                      <tr key={r.id} onClick={() => router.push(unitHref(r.id))} className="cursor-pointer transition-colors hover:bg-muted/30">
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-3">
                            <Thumb url={r.photoUrl} />
                            <Link
                              href={unitHref(r.id)}
                              onClick={(e) => e.stopPropagation()}
                              className="rounded-sm font-medium hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {r.name}
                            </Link>
                          </div>
                        </td>
                        <td className="px-4 py-2 text-muted-foreground">{r.type.name}</td>
                        <td className="px-4 py-2">{maker(r)}</td>
                        <td className="px-4 py-2">{r.locationInStore ?? "—"}</td>
                        <td className="px-4 py-2"><EquipmentStatusChip status={r.status} /></td>
                        <td className="px-4 py-2 tabular-nums">{issues(r)}</td>
                        <td className="px-4 py-2">{last(r)}</td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-4 lg:hidden">
            {groups.map(([id, group]) => (
              <section key={id} className="space-y-2">
                <h3 className="border-b pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{group.name}</h3>
                <ul className="space-y-2">
                  {group.rows.map((r) => (
                    <li key={r.id}>
                      <Link href={unitHref(r.id)} className="flex gap-3 rounded-xl border bg-card p-3 shadow-sm hover:bg-muted/30">
                        <Thumb url={r.photoUrl} />
                        <div className="min-w-0 flex-1 space-y-1 text-sm">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium">{r.name}</span>
                            <EquipmentStatusChip status={r.status} />
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {[r.type.name, maker(r) === "—" ? null : maker(r), r.locationInStore].filter(Boolean).join(" · ")}
                          </p>
                          <p className="text-xs tabular-nums">{issues(r)}</p>
                          {r.lastIssue && <div className="text-xs">{last(r)}</div>}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
