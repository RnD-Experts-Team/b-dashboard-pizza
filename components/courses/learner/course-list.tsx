import { cn } from "@/lib/utils";

/**
 * The learner lists drawn like the other Courses tables: one card, a quiet column
 * header, divided rows. Columns follow the CARD's width (not the window's), since
 * the sidebar takes a good part of the screen; narrower than that, a row stacks.
 */
export const LEARNER_COLUMNS =
  "@[640px]:grid @[640px]:grid-cols-[minmax(0,1fr)_minmax(11rem,0.6fr)_minmax(8rem,0.5fr)_6.5rem] @[640px]:items-center @[640px]:gap-4";

export function CourseListCard({
  columns,
  children,
  className,
}: {
  /** Header words for the first three columns; the fourth is the button. */
  columns: [string, string, string];
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("@container overflow-hidden rounded-xl border bg-card", className)}>
      <div
        aria-hidden
        className={cn(
          "hidden bg-muted/40 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground",
          LEARNER_COLUMNS,
        )}
      >
        {columns.map((label) => (
          <span key={label} className="truncate">
            {label}
          </span>
        ))}
      </div>
      <div className="divide-y @[640px]:border-t">{children}</div>
    </div>
  );
}
