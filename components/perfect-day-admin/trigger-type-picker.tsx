"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { TriggerType } from "@/types/perfect-day-admin.types";
import { CONTROL_CLASS, Controls, Example, Help, Row } from "./trigger-fields";
import { ALL_TYPES, TYPE_GROUPS, UNAVAILABLE_TYPE } from "./trigger-types";

interface Props {
  id: string;
  type: TriggerType;
  onChange: (type: TriggerType) => void;
}

/** "Starts with": the grouped type list, one line on the chosen type, and the full table on demand. */
export function TypePicker({ id, type, onChange }: Props) {
  const t = useTranslations("perfectDayAdmin");
  const tableId = useId();
  const [open, setOpen] = useState(false);

  return (
    <Row label={t("triggers.startsWith")} labelFor={`${id}-type`}>
      <Controls>
        <Select value={type} onValueChange={(v) => onChange(v as TriggerType)}>
          <SelectTrigger id={`${id}-type`} size="sm" className={`${CONTROL_CLASS} min-w-56 gap-2 px-2`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TYPE_GROUPS.map((group) => (
              <SelectGroup key={group.key}>
                <SelectLabel>{t(`triggers.group.${group.key}`)}</SelectLabel>
                {group.types.map((tt) => (
                  <SelectItem key={tt} value={tt}>
                    {t(`triggerType.${tt}`)}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
            <SelectItem value={UNAVAILABLE_TYPE} disabled>
              {t(`triggerType.${UNAVAILABLE_TYPE}`)} {t("triggers.notAvailable")}
            </SelectItem>
          </SelectContent>
        </Select>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={tableId}
          onClick={() => setOpen(!open)}
          className="text-xs font-semibold text-sky-700 underline underline-offset-2 hover:text-sky-800 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:text-sky-300 dark:hover:text-sky-200"
        >
          {open ? t("triggers.hideTypes") : t("triggers.showTypes")}
        </button>
      </Controls>
      <Help>
        {t(`triggers.types.${type}.when`)} <b className="text-foreground/80">{t("triggers.needsLabel")}</b> {t(`triggers.types.${type}.needs`)}{" "}
        <Example>
          {t("triggers.egLabel")} {t(`triggers.types.${type}.eg`)}
        </Example>
      </Help>
      {open && (
        <div id={tableId} className="mt-1.5 max-h-52 overflow-auto rounded-md border border-border">
          <table className="w-full border-separate border-spacing-0 text-xs">
            <thead className="sticky top-0 bg-card">
              <tr>
                <th scope="col" className="w-1/4 border-b border-border px-2 py-1 text-start text-[11px] font-semibold text-muted-foreground">
                  {t("triggers.tableType")}
                </th>
                <th scope="col" className="w-[44%] border-b border-border px-2 py-1 text-start text-[11px] font-semibold text-muted-foreground">
                  {t("triggers.tableMakes")}
                </th>
                <th scope="col" className="border-b border-border px-2 py-1 text-start text-[11px] font-semibold text-muted-foreground">
                  {t("triggers.tableNeeds")}
                </th>
              </tr>
            </thead>
            <tbody>
              {ALL_TYPES.map((tt) => (
                <tr key={tt} className={tt === type ? "bg-muted/50" : undefined}>
                  <th scope="row" className="border-b border-border/50 px-2 py-1.5 text-start align-top font-semibold">
                    {t(`triggerType.${tt}`)}
                  </th>
                  <td className="border-b border-border/50 px-2 py-1.5 align-top">{t(`triggers.types.${tt}.when`)}</td>
                  <td className="border-b border-border/50 px-2 py-1.5 align-top">{t(`triggers.types.${tt}.needs`)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Row>
  );
}
