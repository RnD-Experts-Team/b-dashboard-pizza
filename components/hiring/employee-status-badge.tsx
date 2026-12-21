import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<string, string> = {
  hired: "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  rehired: "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  resigned: "border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-400",
  terminated: "border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-400",
};

export const INACTIVE_STATUSES = ["resigned", "terminated"];

export function statusLabel(status?: string | null): string {
  if (!status) return "—";
  return status.charAt(0).toUpperCase() + status.slice(1);
}

/**
 * Formats a "YYYY-MM-DD" (or ISO) date as a local date without a timezone
 * shift: new Date("2026-12-10T00:00:00Z") would show 12/9 in US timezones.
 */
export function formatStatusDate(dateStr?: string | null): string {
  if (!dateStr) return "—";
  const [y, m, d] = (dateStr.split("T")[0] ?? dateStr).split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString();
}

export function EmployeeStatusBadge({
  status,
  className,
}: {
  status?: string | null;
  className?: string;
}) {
  if (!status) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }

  return (
    <Badge
      variant="outline"
      className={cn("text-xs", STATUS_STYLES[status] ?? "", className)}
    >
      {statusLabel(status)}
    </Badge>
  );
}
