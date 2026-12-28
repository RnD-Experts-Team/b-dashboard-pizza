"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CoverPicker, type CoverChoice } from "@/components/courses/shared/cover-picker";
import { CourseTypeSelect } from "@/components/courses/shared/course-type-select";
import { PublicFields } from "@/components/courses/shared/public-fields";
import { Field, FormError } from "@/components/workbooks/dialog-shell";
import {
  DESCRIPTION_MAX,
  TITLE_MAX,
  changedFields,
  hasChanges,
  validateCourseDraft,
  type CourseFormErrors,
} from "@/lib/courses/course-form";
import { parseCourseError } from "@/lib/courses/errors";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import type { Course, UpdateCoursePayload } from "@/types/courses.types";

const NO_COVER: CoverChoice = { file: null, remove: false };

interface EditDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Only the editable fields are read, so a list row works as well as the full course. */
  course: Pick<
    Course,
    "title" | "description" | "cover_url" | "course_type" | "status" | "is_public" | "public_in_order"
  >;
  /** `POST courses/{id}`; resolves when saved, rejects with a `CourseError`. */
  onSave: (payload: UpdateCoursePayload) => Promise<unknown>;
}

/**
 * Title, description and cover in a popup (they used to be a whole tab). Only the
 * keys that changed are sent, and Save stays off until something did. The dialog
 * starts from the saved course every time it opens, locks while saving, and does
 * not close on a backdrop click when there are unsaved edits.
 */
export function EditDetailsDialog({ open, onOpenChange, course, onSave }: EditDetailsDialogProps) {
  const t = useTranslations("courses.builder.details");
  const tType = useTranslations("courses.types");
  const tPublic = useTranslations("courses.publicFields");
  const errorText = useCourseErrorText();
  const titleId = useId();
  const descriptionId = useId();
  const typeId = useId();

  const [title, setTitle] = useState(course.title);
  const [description, setDescription] = useState(course.description ?? "");
  const [courseTypeId, setCourseTypeId] = useState<number | null>(course.course_type?.id ?? null);
  const [cover, setCover] = useState<CoverChoice>(NO_COVER);
  // Absent on a server without public courses: then there are no switches.
  const publicSupported = course.is_public !== undefined;
  const [isPublic, setIsPublic] = useState(course.is_public ?? false);
  const [inOrder, setInOrder] = useState(course.public_in_order ?? true);
  const [errors, setErrors] = useState<CourseFormErrors>({});
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(course.title);
    setDescription(course.description ?? "");
    setCourseTypeId(course.course_type?.id ?? null);
    setCover(NO_COVER);
    setIsPublic(course.is_public ?? false);
    setInOrder(course.public_in_order ?? true);
    setErrors({});
    setServerErrors({});
    setFormError(null);
    // Read once per opening: a refetch while typing must not wipe the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const payload = useMemo(
    () =>
      changedFields(
        course,
        { title, description, courseTypeId, ...(publicSupported ? { isPublic, publicInOrder: inOrder } : {}) },
        cover,
      ),
    [course, title, description, courseTypeId, cover, publicSupported, isPublic, inOrder],
  );
  const dirty = hasChanges(payload);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving || !dirty) return;

    const found = validateCourseDraft({ title, description });
    setErrors(found);
    setServerErrors({});
    setFormError(null);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      await onSave(payload);
      toast.success(t("saved"));
      onOpenChange(false);
    } catch (e) {
      const err = parseCourseError(e);
      if (err.code === "VALIDATION" && Object.keys(err.fieldErrors).length > 0) {
        setServerErrors(err.fieldErrors);
        const known = new Set(["title", "description", "cover", "remove_cover", "course_type_id", "is_public", "public_in_order"]);
        const other = Object.entries(err.fieldErrors).find(([field]) => !known.has(field));
        if (other) setFormError(other[1]);
      } else {
        setFormError(errorText(err));
      }
    } finally {
      setSaving(false);
    }
  };

  const titleError = errors.title
    ? t(errors.title === "required" ? "titleRequired" : "titleTooLong", { max: TITLE_MAX })
    : serverErrors.title;
  const descriptionError = errors.description
    ? t("descriptionTooLong", { max: DESCRIPTION_MAX })
    : serverErrors.description;

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent
        className="flex max-h-[90vh] w-[95vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => (saving || dirty) && e.preventDefault()}
        onEscapeKeyDown={(e) => saving && e.preventDefault()}
      >
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
          <DialogHeader className="shrink-0 border-b px-5 py-3 pe-10 text-start">
            <DialogTitle className="font-heading font-semibold">{t("dialogTitle")}</DialogTitle>
            <DialogDescription className="text-xs">{t("dialogDescription")}</DialogDescription>
          </DialogHeader>

          {/* Two columns from md, so the whole form is on screen without scrolling. */}
          <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto px-5 py-4 md:grid-cols-2 md:gap-x-5">
            <div className="empty:hidden md:col-span-2">
              <FormError message={formError} />
            </div>

            <div className="min-w-0 space-y-4">

            <Field label={t("fieldTitle")} htmlFor={titleId} required error={titleError}>
              <Input
                id={titleId}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={TITLE_MAX + 50}
                disabled={saving}
                autoFocus
                aria-invalid={Boolean(titleError)}
              />
            </Field>

            <Field
              label={t("fieldDescription")}
              htmlFor={descriptionId}
              error={descriptionError}
              hint={t("descriptionHint", { max: DESCRIPTION_MAX })}
            >
              <Textarea
                id={descriptionId}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={4}
                disabled={saving}
                aria-invalid={Boolean(descriptionError)}
              />
            </Field>

            <Field label={tType("fieldLabel")} htmlFor={typeId} hint={tType("fieldHint")} error={serverErrors.course_type_id}>
              <CourseTypeSelect
                id={typeId}
                value={courseTypeId}
                onChange={setCourseTypeId}
                current={course.course_type}
                disabled={saving}
              />
            </Field>

            </div>

            <div className="min-w-0 space-y-4">
            <Field label={t("fieldCover")}>
              <CoverPicker
                value={cover}
                existingUrl={course.cover_url}
                onChange={setCover}
                disabled={saving}
                serverError={serverErrors.cover}
              />
            </Field>

            {publicSupported && (
              <PublicFields
                isPublic={isPublic}
                inOrder={inOrder}
                onPublicChange={setIsPublic}
                onInOrderChange={setInOrder}
                disabled={saving}
                notice={
                  course.is_public
                    ? null
                    : course.status === "published"
                      ? { text: tPublic("notifyNow"), warn: true }
                      : { text: tPublic("notifyOnPublish") }
                }
                error={serverErrors.is_public ?? serverErrors.public_in_order}
              />
            )}
            </div>
          </div>

          <DialogFooter className="shrink-0 items-center border-t px-5 py-3">
            {dirty && <span className="me-auto text-xs text-muted-foreground">{t("unsaved")}</span>}
            <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={saving || !dirty}>
              {saving && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              {t("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
