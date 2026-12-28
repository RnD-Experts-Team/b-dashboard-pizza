/** The languages a paystub prints in, whatever language the dashboard is in. */
export const PAYSTUB_LANGUAGES = ["en", "es", "ar"] as const;
export type PaystubLanguage = (typeof PAYSTUB_LANGUAGES)[number];

export interface Paystub {
  employee_id: number;
  employee_code: string | null;
  name: string;
  position: string | null;
  week_start: string;
  week_end: string;
  check_date: string;
  total_hours: number;
  regular_hours: number;
  overtime_hours: number;
  base_pay: number;
  overtime_rate: number;
  performance_rate: number;
  /** A fraction: 0.9 is 90%. */
  performance_score: number;
  /** Amounts by line, in printing order; each key has a label. */
  earnings: Record<string, number>;
  gross_pay: number;
  /** Null until the week's taxes are imported; there is no net pay before that. */
  total_tax: number | null;
  deductions: Record<string, number>;
  total_deductions: number;
  net_pay: number | null;
}

export interface StorePaystubs {
  /** First day of every pay week with metrics, newest first. */
  weeks: string[];
  week: string | null;
  paystubs: Paystub[];
  without_paystub: { employee_id: number; name: string }[];
  /** The printed paystub's own labels, per language. */
  labels: Record<PaystubLanguage, Record<string, string>>;
}
