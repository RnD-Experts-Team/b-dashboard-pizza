"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Smile } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { ACTION_LABEL_MAX, ACTION_URL_MAX } from "@/lib/announcements/action";
import { courseIdFromActionUrl } from "@/lib/announcements/course-link";
import { addMention } from "@/lib/announcements/mentions";
import {
  nowLocalInput,
  toLocalInputValue,
  type AnnouncementFormState,
} from "@/lib/announcements/payload";
import type { PollProblem } from "@/lib/announcements/poll-form";
import {
  ANNOUNCEMENT_SETTING_KEYS,
  isKnownAnnouncementType,
  type Announcement,
} from "@/types/announcement.types";
import { AnnouncementEditor } from "../editor/announcement-editor";
import { MediaField } from "../editor/media-field";
import { AccentColorPicker } from "../pickers/accent-color-picker";
import { ExpressionPanel } from "../pickers/expression-panel";
import { ANNOUNCEMENT_TYPE_METAS, typeLabel, typeMetaOf } from "../shared/type-meta";
import type { RecipientsStatus } from "@/lib/hooks/use-announcement-recipients";
import { AttachmentsField } from "./attachments-field";
import { AudienceFields } from "./audience-fields";
import { CourseLinkField } from "./course-link-field";
import { PollFields } from "./poll-fields";
import { QuestionFields } from "./question-fields";
import {
  TITLE_MAX,
  VERSION_MAX,
  fieldToFormMedia,
  formMediaToField,
  type ComposerField,
} from "./composer-draft";

export type ComposerErrors = Partial<Record<ComposerField, string>>;

export interface ComposerFormProps {
  form: AnnouncementFormState;
  onChange: (patch: Partial<AnnouncementFormState>) => void;
  /** Edit mode: the announcement as loaded (for the media of an existing video). */
  original: Announcement | null;
  /** One message per form field, client or server, already filtered to what is still relevant. */
  errors: ComposerErrors;
  /** "The end is before the start": a hint that does not block saving (the server has the last word). */
  windowWarning: string | null;
  disabled?: boolean;
  /** True while a file is being checked or uploaded. */
  onMediaBusyChange: (busy: boolean) => void;
  /** The poll's problems (shown once a save was tried; empty otherwise). */
  pollProblems: PollProblem[];
  /** Someone already voted on the stored poll: its options are frozen. */
  pollLocked: boolean;
  /** The post's author (left out of the people search: the server adds them), or null when unknown. */
  audienceAuthorId: number | null;
  /** Edit of a "specific people" post: the state of loading its names. null = nothing to load. */
  audienceNames: { status: RecipientsStatus; retry: () => void } | null;
}

function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} role="alert" className="text-xs break-words text-destructive">
      {children}
    </p>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <div className="space-y-0.5">
        <h3 id={headingId} className="font-heading text-sm font-semibold">
          {title}
        </h3>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** A switch with its label and a one-line hint, in a bordered row. */
function SwitchRow({
  id,
  label,
  hint,
  checked,
  onCheckedChange,
  disabled,
}: {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  const hintId = `${id}-hint`;
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 space-y-0.5">
        <Label htmlFor={id} className="leading-snug">
          {label}
        </Label>
        {hint && (
          <p id={hintId} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-describedby={hint ? hintId : undefined}
        className="mt-0.5"
      />
    </div>
  );
}

/**
 * The composer's form column: Content (title with emoji, rich text), Media,
 * Style, Details. It owns no state: the dialog holds the form and the errors,
 * and every field's wrapper carries `data-field` so the dialog can scroll to
 * and focus the first field with a problem.
 */
export function ComposerForm({
  form,
  onChange,
  original,
  errors,
  windowWarning,
  disabled = false,
  onMediaBusyChange,
  pollProblems,
  pollLocked,
  audienceAuthorId,
  audienceNames,
}: ComposerFormProps) {
  const t = useTranslations("announcements");
  const tc = useTranslations("announcements.composer");
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  // A button that opens a course shows as a linked course, not as two free fields,
  // unless the address is being typed by hand (it must not turn into a card mid-typing).
  const [urlTyped, setUrlTyped] = useState(false);
  const linkedCourseId = urlTyped ? null : courseIdFromActionUrl(form.actionUrl);

  const titleRef = useRef<HTMLInputElement>(null);

  // Save waits while a picture / video or a file is still uploading.
  const [mediaBusy, setMediaBusy] = useState(false);
  const [filesBusy, setFilesBusy] = useState(false);
  const busy = mediaBusy || filesBusy;
  const onBusyRef = useRef(onMediaBusyChange);
  useEffect(() => {
    onBusyRef.current = onMediaBusyChange;
  }, [onMediaBusyChange]);
  useEffect(() => {
    onBusyRef.current(busy);
  }, [busy]);
  useEffect(() => () => onBusyRef.current(false), []);

  /** Insert at the caret (or replace the selection) without taking focus away from the panel. */
  const insertTitleEmoji = (emoji: string) => {
    const el = titleRef.current;
    const value = form.title;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? start;
    const next = value.slice(0, start) + emoji + value.slice(end);
    if (next.length > TITLE_MAX) return;
    onChange({ title: next });
    const caret = start + emoji.length;
    requestAnimationFrame(() => el?.setSelectionRange(caret, caret));
  };

  const startNow = form.startsAt === "";
  const noEnd = form.endsAt === "";

  const changeStartNow = (checked: boolean) =>
    onChange({ startsAt: checked ? "" : nowLocalInput() });

  const changeNoEnd = (checked: boolean) => {
    if (checked) {
      onChange({ endsAt: "" });
      return;
    }
    // A week after the start (or after now), as a starting point to edit.
    const from = form.startsAt ? new Date(form.startsAt).getTime() : Date.now();
    onChange({
      endsAt: toLocalInputValue(new Date((Number.isNaN(from) ? Date.now() : from) + 7 * 86_400_000)),
    });
  };

  const mediaValue = formMediaToField(form.media, original);
  const knownType = isKnownAnnouncementType(form.type);

  return (
    <div data-slot="composer-form" className="space-y-8">
      {/* ── Content ─────────────────────────────────────────────────────── */}
      <Section title={tc("sections.content")}>
        <div data-field="title" className="space-y-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <Label htmlFor={id("title")}>{tc("fields.title")}</Label>
            <span
              className={cn(
                "text-xs tabular-nums text-muted-foreground",
                form.title.length >= TITLE_MAX && "font-medium text-red-600 dark:text-red-400",
              )}
            >
              {tc("fields.titleCounter", { count: form.title.length, max: TITLE_MAX })}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Input
              ref={titleRef}
              id={id("title")}
              value={form.title}
              onChange={(event) => onChange({ title: event.target.value })}
              maxLength={TITLE_MAX}
              placeholder={tc("fields.titlePlaceholder")}
              disabled={disabled}
              aria-invalid={errors.title ? true : undefined}
              aria-describedby={errors.title ? id("title-error") : undefined}
              autoComplete="off"
              className="min-w-0 flex-1"
            />
            <ExpressionPanel
              onEmojiSelect={insertTitleEmoji}
              side="bottom"
              align="end"
              trigger={
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={disabled}
                  className="shrink-0"
                >
                  <Smile aria-hidden />
                  <span className="sr-only">{tc("fields.emoji")}</span>
                </Button>
              }
            />
          </div>
          {errors.title && <FieldError id={id("title-error")}>{errors.title}</FieldError>}
        </div>

        <div data-field="body" className="space-y-1.5">
          <Label htmlFor={id("body")}>{tc("fields.body")}</Label>
          <AnnouncementEditor
            id={id("body")}
            value={form.body}
            onChange={(html) => onChange({ body: html })}
            onMention={(mention) => onChange({ mentions: addMention(form.mentions, mention) })}
            invalid={!!errors.body}
            disabled={disabled}
            aria-describedby={errors.body ? id("body-error") : id("body-hint")}
          />
          {errors.body ? (
            <FieldError id={id("body-error")}>{errors.body}</FieldError>
          ) : (
            <p id={id("body-hint")} className="text-xs text-muted-foreground">
              {tc("fields.mentionHint")}
            </p>
          )}
        </div>
      </Section>

      {/* ── Media ───────────────────────────────────────────────────────── */}
      <Section title={tc("sections.audience")} description={tc("fields.audienceHint")}>
        <div data-field="audience">
          <AudienceFields
            audience={form.audience}
            recipients={form.recipients}
            roles={form.roles}
            storeIds={form.storeIds}
            includeAuthor={form.includeAuthor}
            onChange={onChange}
            authorId={audienceAuthorId}
            locked={original?.audience_locked ?? false}
            storedCount={original?.recipients_count ?? 0}
            names={audienceNames}
            error={errors.audience}
            disabled={disabled}
          />
        </div>
      </Section>

      <Section title={tc("sections.media")} description={tc("fields.mediaHint")}>
        <div data-field="media">
          <MediaField
            id={id("media")}
            value={mediaValue}
            onChange={(next) => onChange({ media: next ? fieldToFormMedia(next) : null })}
            onBusyChange={setMediaBusy}
            error={errors.media ?? null}
            disabled={disabled}
          />
        </div>
      </Section>

      {/* ── Files ───────────────────────────────────────────────────────── */}
      <Section title={tc("sections.files")} description={tc("fields.filesHint")}>
        <div data-field="attachments">
          <AttachmentsField
            id={id("files")}
            value={form.attachments}
            onChange={(attachments) => onChange({ attachments })}
            requireReading={form.settings.require_reading}
            onBusyChange={setFilesBusy}
            error={errors.attachments ?? null}
            disabled={disabled}
          />
        </div>
      </Section>

      {/* ── Poll ────────────────────────────────────────────────────────── */}
      <Section title={tc("sections.poll")} description={tc("fields.pollHint")}>
        <div data-field="poll">
          <PollFields
            poll={form.poll}
            onChange={(poll) => onChange({ poll })}
            optionsLocked={pollLocked && !!form.poll}
            existingVotes={original?.poll ? (original.poll.total_voters ?? 0) : null}
            problems={pollProblems}
            serverError={errors.poll ?? null}
            disabled={disabled}
          />
        </div>
      </Section>

      {/* ── Question ────────────────────────────────────────────────────── */}
      <Section title={tc("sections.question")} description={tc("fields.questionHint")}>
        <div data-field="question">
          <QuestionFields
            question={form.question}
            onChange={(question) => onChange({ question })}
            existing={original?.question ? { answers: original.question.answers_count ?? null } : null}
            error={errors.question ?? null}
            disabled={disabled}
          />
        </div>
      </Section>

      {/* ── Button ──────────────────────────────────────────────────────── */}
      <Section title={tc("sections.action")} description={tc("fields.actionHint")}>
        <div data-field="action" className="space-y-4">
          <CourseLinkField
            courseId={linkedCourseId}
            onChange={(patch) => {
              setUrlTyped(false);
              onChange(patch);
            }}
            disabled={disabled}
          />
          {linkedCourseId === null ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor={id("action-label")}>{tc("fields.actionLabel")}</Label>
                <Input
                  id={id("action-label")}
                  value={form.actionLabel}
                  onChange={(event) => onChange({ actionLabel: event.target.value })}
                  maxLength={ACTION_LABEL_MAX}
                  placeholder={tc("fields.actionLabelPlaceholder")}
                  disabled={disabled}
                  autoComplete="off"
                  aria-invalid={errors.action ? true : undefined}
                  aria-describedby={errors.action ? id("action-error") : undefined}
                />
              </div>
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor={id("action-url")}>{tc("fields.actionUrl")}</Label>
                <Input
                  id={id("action-url")}
                  value={form.actionUrl}
                  onChange={(event) => {
                    setUrlTyped(true);
                    onChange({ actionUrl: event.target.value });
                  }}
                  maxLength={ACTION_URL_MAX}
                  placeholder={tc("fields.actionUrlPlaceholder")}
                  disabled={disabled}
                  autoComplete="off"
                  inputMode="url"
                  dir="ltr"
                  aria-invalid={errors.action ? true : undefined}
                  aria-describedby={errors.action ? id("action-error") : undefined}
                />
              </div>
              {errors.action && (
                <div className="sm:col-span-2">
                  <FieldError id={id("action-error")}>{errors.action}</FieldError>
                </div>
              )}
            </div>
          ) : (
            errors.action && <FieldError id={id("action-error")}>{errors.action}</FieldError>
          )}
        </div>
      </Section>

      {/* ── Style ───────────────────────────────────────────────────────── */}
      <Section title={tc("sections.style")} description={tc("fields.styleHint")}>
        <div data-field="color">
          <AccentColorPicker
            id={id("color")}
            value={{ start: form.colorStart || null, end: form.colorEnd || null }}
            onChange={(next) => onChange({ colorStart: next.start ?? "", colorEnd: next.end ?? "" })}
            error={errors.color ?? null}
            disabled={disabled}
            previewTitle={form.title.trim() || undefined}
          />
        </div>
      </Section>

      {/* ── Details ─────────────────────────────────────────────────────── */}
      <Section title={tc("sections.details")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div data-field="type" className="min-w-0 space-y-1.5">
            <Label htmlFor={id("type")}>{tc("fields.type")}</Label>
            <Select
              value={form.type}
              onValueChange={(value) => onChange({ type: value })}
              disabled={disabled}
            >
              <SelectTrigger
                id={id("type")}
                className="w-full"
                aria-invalid={errors.type ? true : undefined}
                aria-describedby={errors.type ? id("type-error") : undefined}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ANNOUNCEMENT_TYPE_METAS.map((meta) => (
                  <SelectItem key={meta.type} value={meta.type}>
                    <meta.icon className={meta.text} aria-hidden />
                    {typeLabel(meta, t)}
                  </SelectItem>
                ))}
                {/* A type the backend invented: keep it selectable so editing never silently changes it. */}
                {!knownType && form.type && (
                  <SelectItem value={form.type}>
                    {(() => {
                      const Icon = typeMetaOf(form.type).icon;
                      return <Icon aria-hidden />;
                    })()}
                    {form.type}
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
            {errors.type && <FieldError id={id("type-error")}>{errors.type}</FieldError>}
          </div>

          <div data-field="version" className="min-w-0 space-y-1.5">
            <Label htmlFor={id("version")}>{tc("fields.version")}</Label>
            <Input
              id={id("version")}
              value={form.version}
              onChange={(event) => onChange({ version: event.target.value })}
              maxLength={VERSION_MAX}
              placeholder={tc("fields.versionPlaceholder")}
              disabled={disabled}
              autoComplete="off"
              aria-invalid={errors.version ? true : undefined}
              aria-describedby={errors.version ? id("version-error") : undefined}
            />
            {errors.version && <FieldError id={id("version-error")}>{errors.version}</FieldError>}
          </div>
        </div>

        {/* Schedule: no start / no end are real nulls on the server */}
        <fieldset className="min-w-0 space-y-4 rounded-lg border p-3 sm:p-4">
          <legend className="px-1 text-sm font-medium">{tc("fields.schedule")}</legend>

          <div data-field="starts_at" className="space-y-3">
            <SwitchRow
              id={id("start-now")}
              label={tc("fields.startNow")}
              hint={tc("fields.startNowHint")}
              checked={startNow}
              onCheckedChange={changeStartNow}
              disabled={disabled}
            />
            {!startNow && (
              <div className="space-y-1.5">
                <Label htmlFor={id("starts-at")} className="text-xs text-muted-foreground">
                  {tc("fields.startsAt")}
                </Label>
                <Input
                  id={id("starts-at")}
                  type="datetime-local"
                  value={form.startsAt}
                  onChange={(event) => onChange({ startsAt: event.target.value })}
                  disabled={disabled}
                  aria-invalid={errors.starts_at ? true : undefined}
                  aria-describedby={errors.starts_at ? id("starts-error") : undefined}
                  className="sm:max-w-64"
                />
              </div>
            )}
            {errors.starts_at && <FieldError id={id("starts-error")}>{errors.starts_at}</FieldError>}
          </div>

          <div className="border-t" />

          <div data-field="ends_at" className="space-y-3">
            <SwitchRow
              id={id("no-end")}
              label={tc("fields.noEnd")}
              hint={tc("fields.noEndHint")}
              checked={noEnd}
              onCheckedChange={changeNoEnd}
              disabled={disabled}
            />
            {!noEnd && (
              <div className="space-y-1.5">
                <Label htmlFor={id("ends-at")} className="text-xs text-muted-foreground">
                  {tc("fields.endsAt")}
                </Label>
                <Input
                  id={id("ends-at")}
                  type="datetime-local"
                  value={form.endsAt}
                  onChange={(event) => onChange({ endsAt: event.target.value })}
                  disabled={disabled}
                  aria-invalid={errors.ends_at ? true : undefined}
                  aria-describedby={errors.ends_at ? id("ends-error") : undefined}
                  className="sm:max-w-64"
                />
              </div>
            )}
            {errors.ends_at && <FieldError id={id("ends-error")}>{errors.ends_at}</FieldError>}
            {!errors.ends_at && windowWarning && (
              <p
                role="status"
                className="flex items-start gap-1.5 rounded-md border border-amber-500/25 bg-amber-500/15 px-2.5 py-1.5 text-xs text-amber-700 dark:text-amber-400"
              >
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span className="min-w-0 break-words">{windowWarning}</span>
              </p>
            )}
          </div>
        </fieldset>

        <div className="space-y-4 rounded-lg border p-3 sm:p-4">
          <SwitchRow
            id={id("active")}
            label={tc("fields.active")}
            hint={tc("fields.activeHint")}
            checked={form.isActive}
            onCheckedChange={(checked) => onChange({ isActive: checked })}
            disabled={disabled}
          />
          <div className="border-t" />
          <SwitchRow
            id={id("pinned")}
            label={tc("fields.pinned")}
            hint={tc("fields.pinnedHint")}
            checked={form.isPinned}
            onCheckedChange={(checked) => onChange({ isPinned: checked })}
            disabled={disabled}
          />
        </div>
      </Section>

      {/* ── Interactions: what readers can do ───────────────────────────── */}
      <Section title={tc("sections.interactions")} description={tc("fields.interactionsHint")}>
        <div data-field="settings" className="space-y-4 rounded-lg border p-3 sm:p-4">
          {ANNOUNCEMENT_SETTING_KEYS.map((key, index) => (
            <div key={key} className="space-y-4">
              {index > 0 && <div className="border-t" />}
              <SwitchRow
                id={id(`setting-${key}`)}
                label={tc(`settings.${key}`)}
                hint={
                  key === "require_reading" && !form.settings.require_reading
                    ? tc("settings.require_readingOffHint")
                    : tc(`settings.${key}Hint`)
                }
                checked={form.settings[key]}
                onCheckedChange={(checked) =>
                  onChange({ settings: { ...form.settings, [key]: checked } })
                }
                disabled={disabled || (key === "show_likes_count" && !form.settings.likes_enabled)}
              />
            </div>
          ))}
          {errors.settings && <FieldError id={id("settings-error")}>{errors.settings}</FieldError>}
        </div>
      </Section>
    </div>
  );
}
