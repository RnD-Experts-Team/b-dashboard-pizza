"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, Camera, ChevronDown, ChevronRight, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ANSWER_TYPES,
  CAMERA_TILES,
  CHECK_SETTINGS,
  CHECK_TYPES,
  CHOICE_ACTIONS,
  PROOF_TYPES,
  type AnswerType,
  type CameraTile,
  type CheckSetting,
  type CheckType,
  type ChoiceAction,
  type ProofType,
} from "@/types/perfect-day-admin.types";
import {
  CAMERA_PROOFS,
  DEFAULT_CHECK_PERCENT,
  ITEM_LIST,
  MAX_CHECK_PERCENT,
  MIN_CHECK_PERCENT,
  canRaiseException,
  checksFor,
  emptyChoice,
  emptyItem,
  emptyStep,
  moveItem,
  slugify,
  type ChoiceForm,
  type StepForm,
} from "./model";
import { ItemListFields } from "./item-list-fields";
import { COMPACT_INPUT, CompactSelect, Controls, Example, FieldRow, HelpLine, ToggleBox, type CompactOption } from "./step-field-row";
import { StepPreview } from "./step-preview";
import { OverflowText } from "@/components/perfect-day/overflow-text";

const NONE = "none";
const FOLLOW_UP = "follow_up";
/** The editor beside the preview from lg: the preview keeps a phone-card width. */
const EDITOR_GRID = "lg:grid-cols-[minmax(0,1fr)_22rem]";
const LINK_BUTTON = "text-xs font-semibold text-sky-700 underline underline-offset-2 hover:text-sky-800 dark:text-sky-400 dark:hover:text-sky-300";
const ICON_BUTTON = "size-7 shrink-0";

/** A template the follow-up picker can offer. */
export interface TemplateOption {
  id: number;
  name: string;
}

interface Props {
  steps: StepForm[];
  onChange: (steps: StepForm[]) => void;
  /** Templates a choice can open as a follow-up (the one being edited is left out). */
  templates: TemplateOption[];
}

export function StepsTab({ steps, onChange, templates }: Props) {
  const t = useTranslations("perfectDayAdmin");
  // One step is open at a time; the first to begin with.
  const [openKey, setOpenKey] = useState<string | null>(() => steps[0]?.key ?? null);

  const update = (index: number, patch: Partial<StepForm>) => {
    onChange(steps.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  };

  const add = () => {
    const step = emptyStep();
    onChange([...steps, step]);
    setOpenKey(step.key);
  };

  const remove = (index: number) => {
    const removed = steps[index];
    onChange(steps.filter((_, i) => i !== index));
    // The step that closes with the removed one hands the editor to its neighbour.
    if (removed.key === openKey) setOpenKey((steps[index + 1] ?? steps[index - 1])?.key ?? null);
  };

  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">{t("steps.intro")}</p>

      {steps.length === 0 && (
        <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">{t("steps.empty")}</div>
      )}

      {steps.map((step, index) => (
        <StepItem
          key={step.key}
          step={step}
          askedAfter={step.only_if_yes_step_id ? steps.find((s) => s.id === step.only_if_yes_step_id)?.title : undefined}
          index={index}
          count={steps.length}
          open={step.key === openKey}
          onToggle={() => setOpenKey((current) => (current === step.key ? null : step.key))}
          onChange={(patch) => update(index, patch)}
          onMove={(delta) => onChange(moveItem(steps, index, delta))}
          onRemove={() => remove(index)}
          templates={templates}
        />
      ))}

      <Button type="button" variant="outline" size="sm" onClick={add}>
        <Plus className="size-4" />
        {t("steps.add")}
      </Button>
    </div>
  );
}

/* ── One step: a one-line row, and the editor with its preview when open ── */

interface StepItemProps {
  step: StepForm;
  /** The yes/no step that must be answered Yes for this one to be asked. */
  askedAfter?: string;
  index: number;
  count: number;
  open: boolean;
  onToggle: () => void;
  onChange: (patch: Partial<StepForm>) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
  templates: TemplateOption[];
}

function StepItem({ step, askedAfter, index, count, open, onToggle, onChange, onMove, onRemove, templates }: StepItemProps) {
  const t = useTranslations("perfectDayAdmin");
  const hasAnswer = step.answer_type !== "none";
  const hasProof = step.proof_type !== "none";
  const hasCheck = step.check_type !== null && checksFor(step.answer_type).includes(step.check_type);

  return (
    <div className="rounded-lg border bg-card">
      <div className="flex items-center gap-1.5 px-2 py-1">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 rounded-md p-1 text-start hover:bg-accent"
          aria-expanded={open}
          onClick={onToggle}
        >
          {open ? <ChevronDown className="size-4 shrink-0" /> : <ChevronRight className="size-4 shrink-0 rtl:rotate-180" />}
          <span className="w-5 shrink-0 text-sm tabular-nums text-muted-foreground">{index + 1}</span>
          <OverflowText className="min-w-0 flex-1 truncate text-sm font-medium">{step.title.trim() || t("steps.untitled")}</OverflowText>
          {hasAnswer && (
            <Badge variant="secondary" className="hidden sm:inline-flex">
              {t(`answerType.${step.answer_type}`)}
            </Badge>
          )}
          {hasProof && (
            <Badge variant="outline" className="hidden gap-1 sm:inline-flex">
              <Camera className="size-3" aria-hidden="true" />
              {t(`proofType.${step.proof_type}`)}
            </Badge>
          )}
          {hasCheck && (
            <Badge variant="outline" className="hidden gap-1 sm:inline-flex">
              <ShieldCheck className="size-3" aria-hidden="true" />
              {t("steps.checkMark")}
            </Badge>
          )}
        </button>
        <Button type="button" variant="ghost" size="icon" className={ICON_BUTTON} disabled={index === 0} onClick={() => onMove(-1)} aria-label={t("steps.moveUp")}>
          <ArrowUp className="size-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className={ICON_BUTTON} disabled={index === count - 1} onClick={() => onMove(1)} aria-label={t("steps.moveDown")}>
          <ArrowDown className="size-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className={`${ICON_BUTTON} text-destructive hover:text-destructive`} onClick={onRemove} aria-label={t("steps.remove")}>
          <Trash2 className="size-4" />
        </Button>
      </div>

      {open && (
        <div className={`grid gap-4 border-t p-3 ${EDITOR_GRID}`}>
          <StepEditor step={step} askedAfter={askedAfter} onChange={onChange} templates={templates} />
          <StepPreview step={step} index={index} />
        </div>
      )}
    </div>
  );
}

/* ── The open step, edited in label-left rows ───────────────────────────── */

interface StepEditorProps {
  step: StepForm;
  askedAfter?: string;
  onChange: (patch: Partial<StepForm>) => void;
  templates: TemplateOption[];
}

/** The reason a check does not fit an answer: it needs a number or a list. */
const CHECK_AUDIENCE: Record<CheckType, "numbers" | "lists"> = {
  equals_setting: "numbers",
  within_pos_tolerance: "numbers",
  percent_of_target: "lists",
};

function StepEditor({ step, askedAfter, onChange, templates }: StepEditorProps) {
  const t = useTranslations("perfectDayAdmin");
  const id = `pd-step-${useId()}`;
  const [answersOpen, setAnswersOpen] = useState(false);
  const hasAnswer = step.answer_type !== "none";
  const hasProof = step.proof_type !== "none";
  const hasCamera = CAMERA_PROOFS.includes(step.proof_type);
  const checks = checksFor(step.answer_type);
  const exception = step.exception_template_id;
  // An exception template the list no longer offers (deleted) stays visible.
  const knownException = exception === null || templates.some((tpl) => tpl.id === exception);
  const templateOptions: CompactOption[] = templates.map((tpl) => ({ value: String(tpl.id), label: tpl.name }));
  const exceptionKey = step.answer_type === ITEM_LIST ? "exceptionFlagged" : "exceptionFails";

  const setTitle = (title: string) => {
    onChange({ title, ...(step.slugTouched ? {} : { slug: slugify(title, "_") }) });
  };

  const setChoice = (ci: number, patch: Partial<ChoiceForm>) => {
    onChange({ choices: step.choices.map((c, i) => (i === ci ? { ...c, ...patch } : c)) });
  };

  const setAnswerType = (answer_type: AnswerType) => {
    const startsList = answer_type === ITEM_LIST && step.item_source === null;
    const listItems = step.items.length === 0 ? [emptyItem()] : step.items;
    onChange({
      answer_type,
      // A choice step starts with one empty choice so the inline editor is not blank.
      choices: answer_type === "choice" && step.choices.length === 0 ? [emptyChoice()] : step.choices,
      // A new item list starts as a fixed list with one empty row.
      ...(startsList ? { item_source: "fixed" as const, items: listItems } : {}),
      // A check the new answer type cannot carry is dropped.
      ...(step.check_type !== null && !checksFor(answer_type).includes(step.check_type) ? { check_type: null, check_setting: null } : {}),
    });
  };

  const setCheckType = (value: string) => {
    const check_type = value === NONE ? null : (value as CheckType);
    onChange({
      check_type,
      check_setting: check_type === "equals_setting" ? (step.check_setting ?? "register_float") : null,
      ...(check_type === "percent_of_target" && step.check_percent.trim() === "" ? { check_percent: String(DEFAULT_CHECK_PERCENT) } : {}),
    });
  };

  const checkOptions: CompactOption[] = [
    { value: NONE, label: t("steps.checkNone") },
    ...CHECK_TYPES.map((check) => {
      const label = t(`checkType.${check}.label`);
      const fits = checks.includes(check);
      return { value: check, label: fits ? label : t(`steps.checkOnly.${CHECK_AUDIENCE[check]}`, { label }), disabled: !fits };
    }),
  ];
  const checkHelpKey = checks.length > 0 ? "steps.checkAny" : "steps.checkUnsupported";
  const checkHelp = step.check_type ? t(`checkType.${step.check_type}.hint`) : t(checkHelpKey);

  return (
    <div className="min-w-0">
      <FieldRow label={t("steps.title")} htmlFor={`${id}-title`} required first>
        <Input id={`${id}-title`} className={`${COMPACT_INPUT} w-full`} value={step.title} onChange={(e) => setTitle(e.target.value)} />
        <HelpLine>{askedAfter ? t("steps.askedAfter", { title: askedAfter }) : t("steps.titleHelp")}</HelpLine>
      </FieldRow>

      <FieldRow label={t("steps.tip")} htmlFor={`${id}-tip`}>
        <Textarea id={`${id}-tip`} rows={1} className="min-h-7 w-full px-2 py-1 text-[13px] md:text-[13px]" value={step.tip} onChange={(e) => onChange({ tip: e.target.value })} />
        <HelpLine>{t("steps.tipHelp")}</HelpLine>
      </FieldRow>

      <FieldRow label={t("steps.slug")} htmlFor={`${id}-slug`} required>
        <Input
          id={`${id}-slug`}
          dir="ltr"
          className={`${COMPACT_INPUT} w-full max-w-72`}
          value={step.slug}
          onChange={(e) => onChange({ slug: e.target.value, slugTouched: true })}
        />
        <HelpLine>{t("steps.slugHint")}</HelpLine>
      </FieldRow>

      {/* Answer */}
      <FieldRow label={t("steps.answerType")} htmlFor={`${id}-answer`}>
        <Controls>
          <CompactSelect
            id={`${id}-answer`}
            value={step.answer_type}
            onChange={(v) => setAnswerType(v as AnswerType)}
            className="min-w-48"
            options={ANSWER_TYPES.map((a) => ({ value: a, label: t(`answerType.${a}`) }))}
          />
          {hasAnswer && <ToggleBox label={t("steps.required")} checked={step.answer_required} onChange={(v) => onChange({ answer_required: v })} />}
          <button type="button" className={LINK_BUTTON} aria-expanded={answersOpen} aria-controls={`${id}-answers`} onClick={() => setAnswersOpen((open) => !open)}>
            {answersOpen ? t("steps.hideList") : t("steps.whatMean")}
          </button>
        </Controls>
        <HelpLine>
          <span>{t(`steps.answerHelp.${step.answer_type}.what`)}</span>{" "}
          <Example>{t("steps.example", { text: t(`steps.answerHelp.${step.answer_type}.eg`) })}</Example>
          {hasAnswer && <> {step.answer_required ? t("steps.requiredOn") : t("steps.requiredOff")}</>}
        </HelpLine>
        {answersOpen && (
          <div id={`${id}-answers`} className="mt-1.5 max-h-52 overflow-auto rounded-md border border-border">
            <table className="w-full border-separate border-spacing-0 text-xs">
              <thead>
                <tr className="text-muted-foreground">
                  <th scope="col" className="w-1/4 border-b px-2 py-1 text-start font-semibold">
                    {t("steps.colAnswer")}
                  </th>
                  <th scope="col" className="w-2/5 border-b px-2 py-1 text-start font-semibold">
                    {t("steps.colManager")}
                  </th>
                  <th scope="col" className="border-b px-2 py-1 text-start font-semibold">
                    {t("steps.colExample")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {ANSWER_TYPES.map((a) => (
                  <tr key={a} className="align-top">
                    <th scope="row" className="border-b border-border/60 px-2 py-1 text-start font-semibold">
                      {t(`answerType.${a}`)}
                    </th>
                    <td className="border-b border-border/60 px-2 py-1">{t(`steps.answerHelp.${a}.what`)}</td>
                    <td className="border-b border-border/60 px-2 py-1 text-muted-foreground">{t(`steps.answerHelp.${a}.eg`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </FieldRow>

      {/* Choices */}
      {step.answer_type === "choice" && (
        <FieldRow label={t("steps.choices")} required>
          <div className="space-y-1">
            {step.choices.map((choice, ci) => (
              <ChoiceRow
                key={choice.key}
                choice={choice}
                index={ci}
                count={step.choices.length}
                templates={templates}
                onChange={(patch) => setChoice(ci, patch)}
                onMove={(delta) => onChange({ choices: moveItem(step.choices, ci, delta) })}
                onRemove={() => onChange({ choices: step.choices.filter((_, i) => i !== ci) })}
              />
            ))}
          </div>
          <HelpLine>{t("steps.choicesHelp")}</HelpLine>
          <Button type="button" variant="outline" size="sm" className="mt-1.5 h-7 px-2 text-xs" onClick={() => onChange({ choices: [...step.choices, emptyChoice()] })}>
            <Plus className="size-3.5" />
            {t("steps.addChoice")}
          </Button>
        </FieldRow>
      )}

      {/* Item list: where the rows come from, the columns, the flag rule */}
      {step.answer_type === ITEM_LIST && <ItemListFields step={step} onChange={onChange} />}

      {/* Proof */}
      <FieldRow label={t("steps.proofType")} htmlFor={`${id}-proof`}>
        <Controls>
          <CompactSelect
            id={`${id}-proof`}
            value={step.proof_type}
            onChange={(v) => onChange({ proof_type: v as ProofType })}
            className="min-w-40"
            options={PROOF_TYPES.map((p) => ({ value: p, label: t(`proofType.${p}`) }))}
          />
          {hasCamera && (
            <CompactSelect
              ariaLabel={t("steps.cameraTile")}
              value={step.camera_tile ?? NONE}
              onChange={(v) => onChange({ camera_tile: v === NONE ? null : (v as CameraTile) })}
              className="min-w-36"
              options={[{ value: NONE, label: t("steps.cameraTileNone") }, ...CAMERA_TILES.map((c) => ({ value: c, label: t(`cameraTile.${c}`) }))]}
            />
          )}
          {hasProof && (
            <>
              <ToggleBox label={t("steps.required")} checked={step.proof_required} onChange={(v) => onChange({ proof_required: v })} />
              <ToggleBox label={t("steps.proofMultiple")} checked={step.proof_multiple} onChange={(v) => onChange({ proof_multiple: v })} />
            </>
          )}
        </Controls>
        <HelpLine>{t(`steps.proofHelp.${step.proof_type}`)}</HelpLine>
      </FieldRow>

      {/* Check */}
      <FieldRow label={t("steps.checkType")} htmlFor={`${id}-check`}>
        <Controls>
          <CompactSelect id={`${id}-check`} value={step.check_type ?? NONE} onChange={setCheckType} className="min-w-52" options={checkOptions} />
          {step.check_type === "equals_setting" && (
            <>
              <label htmlFor={`${id}-setting`}>{t("steps.checkSetting")}</label>
              <CompactSelect
                id={`${id}-setting`}
                value={step.check_setting ?? NONE}
                onChange={(v) => onChange({ check_setting: v === NONE ? null : (v as CheckSetting) })}
                className="min-w-32"
                options={CHECK_SETTINGS.map((c) => ({ value: c, label: t(`checkSetting.${c}`) }))}
              />
            </>
          )}
          {step.check_type === "percent_of_target" && (
            <>
              <label htmlFor={`${id}-percent`}>
                {t("steps.checkPercent")} <span className="text-destructive">*</span>
              </label>
              <Input
                id={`${id}-percent`}
                type="number"
                inputMode="numeric"
                min={MIN_CHECK_PERCENT}
                max={MAX_CHECK_PERCENT}
                className={`${COMPACT_INPUT} w-16`}
                value={step.check_percent}
                onChange={(e) => onChange({ check_percent: e.target.value })}
              />
              <span aria-hidden="true">{t("steps.percentSign")}</span>
            </>
          )}
          {canRaiseException(step) && (
            <>
              <label htmlFor={`${id}-exception`}>{t(`steps.${exceptionKey}`)}</label>
              <CompactSelect
                id={`${id}-exception`}
                value={exception === null ? NONE : String(exception)}
                onChange={(v) => onChange({ exception_template_id: v === NONE ? null : Number(v) })}
                className="min-w-44"
                options={[
                  { value: NONE, label: t("steps.exceptionNone") },
                  ...(knownException || exception === null ? [] : [{ value: String(exception), label: `#${exception}` }]),
                  ...templateOptions,
                ]}
              />
            </>
          )}
        </Controls>
        <HelpLine>
          {checkHelp} {canRaiseException(step) && t("steps.exceptionHint")}
        </HelpLine>
      </FieldRow>
    </div>
  );
}

/* ── One choice, edited inline ──────────────────────────────────────────── */

interface ChoiceRowProps {
  choice: ChoiceForm;
  index: number;
  count: number;
  templates: TemplateOption[];
  onChange: (patch: Partial<ChoiceForm>) => void;
  onMove: (delta: number) => void;
  onRemove: () => void;
}

function ChoiceRow({ choice, index, count, templates, onChange, onMove, onRemove }: ChoiceRowProps) {
  const t = useTranslations("perfectDayAdmin");
  const followUp = choice.follow_up_template_id;
  // "Open a follow-up task" was picked and its template is still to be chosen.
  const [picking, setPicking] = useState(false);
  const thenValue = choice.action ?? (followUp !== null || picking ? FOLLOW_UP : NONE);
  const showFollowUp = thenValue === FOLLOW_UP || followUp !== null;
  // A follow-up that points to a template the list no longer offers (deleted) stays visible.
  const knownFollowUp = followUp === null || templates.some((tpl) => tpl.id === followUp);
  const noTemplates = templates.length === 0 && followUp === null;

  const setThen = (value: string) => {
    setPicking(value === FOLLOW_UP);
    if (value === FOLLOW_UP) {
      onChange({ action: null });
      return;
    }
    // An action and a follow-up are alternatives here: picking one clears the other.
    onChange({ action: value === NONE ? null : (value as ChoiceAction), follow_up_template_id: null, follow_up_due_minutes: "" });
  };

  const thenOptions: CompactOption[] = [
    { value: NONE, label: t("steps.thenNone") },
    { value: FOLLOW_UP, label: noTemplates ? t("steps.thenFollowUpNoTemplates") : t("steps.thenFollowUp"), disabled: noTemplates },
    ...CHOICE_ACTIONS.map((a) => ({ value: a, label: t(`choiceAction.${a}`) })),
  ];

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <Input
        className={`${COMPACT_INPUT} min-w-32 flex-1`}
        value={choice.label}
        onChange={(e) => onChange({ label: e.target.value })}
        placeholder={t("steps.choiceLabel")}
        aria-label={t("steps.choiceLabel")}
      />
      <span>{t("steps.then")}</span>
      <CompactSelect ariaLabel={t("steps.choiceAction")} value={thenValue} onChange={setThen} className="min-w-44" options={thenOptions} />
      {showFollowUp && (
        <>
          <CompactSelect
            ariaLabel={t("steps.followUp")}
            value={followUp === null ? "" : String(followUp)}
            onChange={(v) => onChange({ follow_up_template_id: Number(v) })}
            placeholder={t("steps.followUpPick")}
            className="min-w-40"
            options={[
              ...(knownFollowUp || followUp === null ? [] : [{ value: String(followUp), label: `#${followUp}` }]),
              ...templates.map((tpl) => ({ value: String(tpl.id), label: tpl.name })),
            ]}
          />
          {followUp !== null && (
            <>
              <span>{t("steps.dueIn")}</span>
              <Input
                type="number"
                inputMode="numeric"
                className={`${COMPACT_INPUT} w-16`}
                value={choice.follow_up_due_minutes}
                onChange={(e) => onChange({ follow_up_due_minutes: e.target.value })}
                placeholder={t("steps.followUpDuePlaceholder")}
                aria-label={t("steps.followUpDue")}
              />
              <span>{t("steps.minutesShort")}</span>
            </>
          )}
        </>
      )}
      <span className="ms-auto flex items-center">
        <Button type="button" variant="ghost" size="icon" className={ICON_BUTTON} disabled={index === 0} onClick={() => onMove(-1)} aria-label={t("steps.moveUp")}>
          <ArrowUp className="size-3.5" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className={ICON_BUTTON} disabled={index === count - 1} onClick={() => onMove(1)} aria-label={t("steps.moveDown")}>
          <ArrowDown className="size-3.5" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className={`${ICON_BUTTON} text-destructive hover:text-destructive`} onClick={onRemove} aria-label={t("steps.removeChoice")}>
          <X className="size-3.5" />
        </Button>
      </span>
    </div>
  );
}
