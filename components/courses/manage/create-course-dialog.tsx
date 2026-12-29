"use client";

import { useEffect, useId, useState } from "react";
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
import { Field, FormError } from "@/components/workbooks/dialog-shell";
import { CoverPicker, type CoverChoice } from "@/components/courses/shared/cover-picker";
import { CourseTypeSelect } from "@/components/courses/shared/course-type-select";
import { PublicFields } from "@/components/courses/shared/public-fields";
import { coursesService } from "@/lib/api/services/courses.service";
import {
  DESCRIPTION_MAX,
  TITLE_MAX,
  validateCourseDraft,
  type CourseFormErrors,
} from "@/lib/courses/course-form";
import { parseCourseError } from "@/lib/courses/errors";
import { useCourseErrorText } from "@/lib/hooks/use-course-error-text";
import type { CourseDetail } from "@/types/courses.types";

interface CreateCourseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The new course (always a draft); the page opens its builder. */
  onCreated: (course: CourseDetail) => void;
  /** The server knows public courses: offer the switches. */
  publicSupported: boolean;
}

const NO_COVER: CoverChoice = { file: null, remove: false };

/**
 * New course: title, description, an optional cover. A course always starts as a
 * draft; lessons are added in the builder. The request is multipart only when a
 * cover is picked (the service decides). The dialog keeps itself open and
 * locked while saving, and starts empty every time it opens.
 */
export function CreateCourseDialog({ open, onOpenChange, onCreated, publicSupported }: CreateCourseDialogProps) {
  const t = useTranslations("courses.create");
  const tType = useTranslations("courses.types");
  const tPublic = useTranslations("courses.publicFields");
  const errorText = useCourseErrorText();
  const titleId = useId();
  const descriptionId = useId();
  const typeId = useId();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [courseTypeId, setCourseTypeId] = useState<number | null>(null);
  const [cover, setCover] = useState<CoverChoice>(NO_COVER);
  const [isPublic, setIsPublic] = useState(false);
  const [inOrder, setInOrder] = useState(true);
  const [errors, setErrors] = useState<CourseFormErrors>({});
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setDescription("");
    setCourseTypeId(null);
    setCover(NO_COVER);
    setIsPublic(false);
    setInOrder(true);
    setErrors({});
    setServerErrors({});
    setFormError(null);
  }, [open]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;

    const found = validateCourseDraft({ title, description });
    setErrors(found);
    setServerErrors({});
    setFormError(null);
    if (Object.keys(found).length > 0) return;

    setBusy(true);
    try {
      const course = await coursesService.create({
        title: title.trim(),
        ...(description.trim() ? { description: description.trim() } : {}),
        ...(courseTypeId ? { course_type_id: courseTypeId } : {}),
        ...(cover.file ? { cover: cover.file } : {}),
        ...(publicSupported && isPublic ? { is_public: true, public_in_order: inOrder } : {}),
      });
      toast.success(t("created"));
      onOpenChange(false);
      onCreated(course);
    } catch (e) {
      const err = parseCourseError(e);
      if (err.code === "VALIDATION" && Object.keys(err.fieldErrors).length > 0) {
        setServerErrors(err.fieldErrors);
        // A message for a field this form doesn't have still has to be said somewhere.
        const known = new Set(["title", "description", "cover", "course_type_id", "is_public", "public_in_order"]);
        const other = Object.entries(err.fieldErrors).find(([field]) => !known.has(field));
        if (other) setFormError(other[1]);
      } else {
        setFormError(errorText(err));
      }
    } finally {
      setBusy(false);
    }
  };

  const titleError = errors.title
    ? t(errors.title === "required" ? "titleRequired" : "titleTooLong", { max: TITLE_MAX })
    : serverErrors.title;
  const descriptionError = errors.description
    ? t("descriptionTooLong", { max: DESCRIPTION_MAX })
    : serverErrors.description;

  return (
    <Dialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent
        className="flex max-h-[90vh] w-[95vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onInteractOutside={(e) => busy && e.preventDefault()}
        onEscapeKeyDown={(e) => busy && e.preventDefault()}
      >
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
          <DialogHeader className="shrink-0 border-b px-5 py-3 pe-10 text-start">
            <DialogTitle className="font-heading font-semibold">{t("title")}</DialogTitle>
            <DialogDescription className="text-xs">{t("description")}</DialogDescription>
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
                placeholder={t("titlePlaceholder")}
                maxLength={TITLE_MAX + 50}
                disabled={busy}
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
                disabled={busy}
                aria-invalid={Boolean(descriptionError)}
              />
            </Field>

            <Field label={tType("fieldLabel")} htmlFor={typeId} hint={tType("fieldHint")} error={serverErrors.course_type_id}>
              <CourseTypeSelect id={typeId} value={courseTypeId} onChange={setCourseTypeId} disabled={busy} />
            </Field>

            </div>

            <div className="min-w-0 space-y-4">
            <Field label={t("fieldCover")}>
              <CoverPicker value={cover} onChange={setCover} disabled={busy} serverError={serverErrors.cover} />
            </Field>

            {publicSupported && (
              <PublicFields
                isPublic={isPublic}
                inOrder={inOrder}
                onPublicChange={setIsPublic}
                onInOrderChange={setInOrder}
                disabled={busy}
                // A new course is a draft: nothing is sent until it is published.
                notice={{ text: tPublic("notifyOnPublish") }}
                error={serverErrors.is_public ?? serverErrors.public_in_order}
              />
            )}
            </div>
          </div>

          <DialogFooter className="shrink-0 border-t px-5 py-3">
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              {t("cancel")}
            </Button>
            <Button type="submit" disabled={busy}>
              {busy && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
              {t("submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
