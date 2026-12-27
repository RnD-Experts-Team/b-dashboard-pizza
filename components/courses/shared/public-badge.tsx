import { Globe } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";

/** "Public": in the course library. Nothing when the course is private. */
export function PublicBadge({ isPublic }: { isPublic: boolean | undefined }) {
  const t = useTranslations("courses.publicFields");
  if (!isPublic) return null;
  return (
    <Badge variant="outline" className="shrink-0 gap-1 px-2 py-0 text-[11px] font-medium">
      <Globe className="h-3 w-3" aria-hidden />
      {t("badge")}
    </Badge>
  );
}
