import { Globe } from "lucide-react";
import { useTranslations } from "next-intl";

/** "Public": in the course library. Quiet text, not a second pill. Nothing when private. */
export function PublicBadge({ isPublic }: { isPublic: boolean | undefined }) {
  const t = useTranslations("courses.publicFields");
  if (!isPublic) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
      <Globe className="h-3 w-3" aria-hidden />
      {t("badge")}
    </span>
  );
}
