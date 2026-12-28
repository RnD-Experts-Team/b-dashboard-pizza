import { addDays, format, parseISO } from "date-fns";

const DATE_FORMAT = "MM/dd/yyyy";
const WEEK_LENGTH_DAYS = 7;

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const formatUsd = (amount: number): string => usd.format(amount);

export const formatDay = (day: string): string => format(parseISO(day), DATE_FORMAT);

/** The Tuesday to Monday pay week that starts on this day. */
export function periodLabel(weekStart: string): string {
  const end = addDays(parseISO(weekStart), WEEK_LENGTH_DAYS - 1);
  return `${formatDay(weekStart)} - ${format(end, DATE_FORMAT)}`;
}
