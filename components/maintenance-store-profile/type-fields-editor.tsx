"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { EquipmentTypeFieldInput } from "@/types/maintenance-system";

/** The extra fields of an equipment type: rename, remove, add. */
export function TypeFieldsEditor({
  id,
  fields,
  onChange,
}: {
  id: string;
  fields: EquipmentTypeFieldInput[];
  onChange: (fields: EquipmentTypeFieldInput[]) => void;
}) {
  const t = useTranslations("maintenanceSystem");
  return (
    <div className="space-y-2">
      {fields.map((field, i) => (
        <div key={field.id ?? `new-${i}`} className="flex gap-2">
          <Input
            id={i === 0 ? id : undefined}
            value={field.name}
            onChange={(e) => onChange(fields.map((f, at) => (at === i ? { ...f, name: e.target.value } : f)))}
            aria-label={t("storeProfile.fieldName")}
            placeholder={t("storeProfile.fieldNameExample")}
            autoComplete="off"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="shrink-0"
            onClick={() => onChange(fields.filter((_, at) => at !== i))}
            aria-label={t("storeProfile.removeField", { name: field.name })}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...fields, { name: "" }])}>
        <Plus className="me-1.5 h-4 w-4" aria-hidden="true" />
        {t("storeProfile.addField")}
      </Button>
    </div>
  );
}
