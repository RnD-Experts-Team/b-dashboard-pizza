import { ClipboardPaste } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** The look of an area that takes a paste: it lights up under the mouse. */
export const PASTE_AREA = "rounded-lg border border-dashed border-border p-2.5 transition-colors [@media(hover:hover)]:hover:border-foreground/50 [@media(hover:hover)]:hover:bg-muted/60";

/** Says that Ctrl+V works here. Left out on a phone or tablet, which has neither a mouse nor the keys. */
export function PasteHint({ className }: { className?: string }) {
  const t = useTranslations("perfectDay.proof");
  return (
    <p className={cn("hidden items-center gap-1.5 text-[11px] text-muted-foreground [@media(hover:hover)]:flex", className)}>
      <ClipboardPaste className="size-3 shrink-0" aria-hidden="true" />
      <span>
        {t.rich("pasteHint", { kbd: (keys) => <kbd dir="ltr" className="rounded border border-border bg-muted px-1 font-sans text-[10px] font-medium">{keys}</kbd> })}
      </span>
    </p>
  );
}
