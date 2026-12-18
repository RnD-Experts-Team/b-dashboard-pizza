"use client";

import { useEffect, useMemo, useState } from "react";
import { Tags } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { SearchableSelect, type SearchableSelectOption } from "@/components/shared/searchable-select";
import { CourseTypesDialog } from "@/components/courses/shared/course-types-dialog";
import { useCoursesAccess } from "@/lib/hooks/use-courses-access";
import { useCourseTypesStore } from "@/lib/store/course-types.store";
import type { CourseType } from "@/types/courses.types";

/** "No type" in the dropdown: a real option, so a picked type can be undone. */
const NONE = 0;

interface CourseTypeSelectProps {
  value: number | null;
  onChange: (value: number | null) => void;
  /**
   * The type the course has now. It stays pickable (and named) even when it was
   * deleted from the list, so saving the form does not silently drop it.
   */
  current?: CourseType | null;
  disabled?: boolean;
  id?: string;
}

/**
 * The type dropdown of the course forms (optional), with a "Manage types" button
 * for people who may manage courses. Types are shared through one store, so a
 * type added in the manager is in the dropdown at once.
 */
export function CourseTypeSelect({ value, onChange, current, disabled, id }: CourseTypeSelectProps) {
  const t = useTranslations("courses.types");
  const { canManage } = useCoursesAccess();
  const { types, status, load } = useCourseTypesStore();
  const [manageOpen, setManageOpen] = useState(false);

  useEffect(() => {
    void load();
  }, [load]);

  const options = useMemo<SearchableSelectOption<number>[]>(() => {
    const list = [...types];
    if (current && !list.some((x) => x.id === current.id)) list.push(current);
    return [{ value: NONE, label: t("none") }, ...list.map((x) => ({ value: x.id, label: x.name }))];
  }, [types, current, t]);

  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <SearchableSelect<number>
          id={id}
          options={options}
          value={value ?? NONE}
          onChange={(next) => onChange(next === NONE ? null : next)}
          placeholder={t("none")}
          searchPlaceholder={t("searchIn")}
          emptyText={t("noMatches")}
          loading={status === "loading" && !types.length}
          disabled={disabled}
          ariaLabel={t("fieldLabel")}
        />
      </div>
      {canManage && (
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 shrink-0 gap-1.5"
            disabled={disabled}
            onClick={() => setManageOpen(true)}
          >
            <Tags className="h-4 w-4" aria-hidden />
            {t("manage")}
          </Button>
          <CourseTypesDialog open={manageOpen} onOpenChange={setManageOpen} />
        </>
      )}
    </div>
  );
}
