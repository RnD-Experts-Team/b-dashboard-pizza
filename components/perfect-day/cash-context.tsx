"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import type { CashContext } from "@/types/perfect-day.types";
import { OverflowText } from "./overflow-text";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const asMoney = (value: number | string | null | undefined): string | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? money.format(n) : null;
};

/**
 * What a cash task knows about yesterday and the store's settings. One line until tapped, so the steps come first;
 * always open where the task has room for it beside the steps. */
export function CashContextCard({ context }: { context: CashContext }) {
  const t = useTranslations("perfectDay.cash");
  const [open, setOpen] = useState(false);
  const rows: Array<[string, string | null]> = [
    [t("cashSales"), asMoney(context.cash_sales)],
    [t("overShort"), asMoney(context.over_short)],
    [t("registerFloat"), asMoney(context.register_float)],
    [t("safeFund"), asMoney(context.safe_fund_amount)],
    [t("bank"), context.bank_name ? `${context.bank_name}${context.bank_account_ending ? ` ···· ${context.bank_account_ending}` : ""}` : null],
  ];
  const shown = rows.filter(([, value]) => value !== null);
  if (shown.length === 0) return null;
  return (
    <section className="rounded-xl border border-border bg-muted/40 text-xs">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-start font-medium text-muted-foreground hover:text-foreground @2xl/task:hidden"
      >
        {t("title")}
        <ChevronDown className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      <p className="hidden px-4 pb-2 pt-3 font-medium text-muted-foreground @2xl/task:block">{t("title")}</p>
      <dl className={cn("grid grid-cols-2 gap-x-3 gap-y-2 px-4 pb-3", !open && "hidden @2xl/task:grid")}>
        {shown.map(([label, value]) => {
          // The bank name is text, not a figure: it takes the whole row and wraps, never cut off.
          const wide = label === t("bank");
          return (
            <div key={label} className={cn("flex min-w-0 flex-col", wide && "col-span-2")}>
              <dt className="text-muted-foreground">{label}</dt>
              {wide ? (
                <dd className="break-words font-medium tabular-nums">{value}</dd>
              ) : (
                <OverflowText as="dd" className="truncate font-medium tabular-nums">
                  {value}
                </OverflowText>
              )}
            </div>
          );
        })}
      </dl>
    </section>
  );
}
