import { cn } from "@/lib/utils";
import { reportAttrs } from "@/lib/report-problem/attributes";

interface PageHeaderProps {
  title: string;
  description?: string;
  children?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  children,
  className,
}: PageHeaderProps) {
  return (
    <div
      {...reportAttrs({ target: "header", label: title })}
      className={cn(
        "flex flex-col gap-4 md:flex-row md:items-center md:justify-between",
        className
      )}
    >
      {/* The title gives way first (down to 10rem); only then do the controls wrap. */}
      <div className="space-y-1 md:min-w-40 md:shrink-[9999]">
        <h1 className="font-heading text-2xl font-bold tracking-tight">{title}</h1>
        {description && (
          <p className="text-muted-foreground">{description}</p>
        )}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2 md:justify-end">{children}</div>}
    </div>
  );
}
