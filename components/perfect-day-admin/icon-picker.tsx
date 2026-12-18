"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { CATEGORY_ICON, TEMPLATE_ICON } from "@/lib/perfect-day/icons";
import { TEMPLATE_ICONS, type TemplateCategory, type TemplateIcon } from "@/types/perfect-day-admin.types";

interface Props {
  value: TemplateIcon | null;
  category: TemplateCategory;
  onChange: (icon: TemplateIcon | null) => void;
}

/** The icon of a template: "Category icon (default)" or one of the fixed lucide icons the engine accepts. */
export function IconPicker({ value, category, onChange }: Props) {
  const t = useTranslations("perfectDayAdmin");
  const CategoryIcon = CATEGORY_ICON[category];

  return (
    <div className="space-y-2 sm:col-span-2">
      <Label>
        {t("details.icon")}
        {value && <span className="ms-2 font-normal text-muted-foreground">{value}</span>}
      </Label>
      <div role="group" aria-label={t("details.icon")} className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant={value === null ? "default" : "outline"}
          aria-pressed={value === null}
          className="h-8 gap-1.5"
          onClick={() => onChange(null)}
        >
          <CategoryIcon className="size-4" aria-hidden="true" />
          {t("details.iconDefault")}
        </Button>
        {TEMPLATE_ICONS.map((name) => {
          const Icon = TEMPLATE_ICON[name];
          return (
            <Button
              key={name}
              type="button"
              size="icon"
              variant={value === name ? "default" : "outline"}
              aria-pressed={value === name}
              aria-label={name}
              className="size-8"
              onClick={() => onChange(name)}
            >
              <Icon className="size-4" aria-hidden="true" />
            </Button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">{t("details.iconHint")}</p>
    </div>
  );
}
