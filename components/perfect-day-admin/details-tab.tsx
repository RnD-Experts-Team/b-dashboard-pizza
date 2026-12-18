"use client";

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { RoleCatalog } from "@/lib/hooks/use-perfect-day-admin";
import { PERMISSION } from "@/lib/perfect-day/constants";
import { FILL_MODES, TEMPLATE_CATEGORIES, type TaskFillMode, type TemplateCategory } from "@/types/perfect-day-admin.types";
import { slugify, type TemplateForm } from "./model";
import { IconPicker } from "./icon-picker";
import { RoleChipsPicker } from "./role-chips-picker";
import { RolePermissionNote, RolesPageHint } from "./role-permission-note";

const OVERSEER_PERMISSIONS = [PERMISSION.viewOversight];
/** The fill mode that cannot be picked yet; a template that already has it keeps it. */
const UNAVAILABLE_MODE: TaskFillMode = "shift_owner";
const INPUT_CLASS = "h-8 text-[13px] md:text-[13px]";
const TEXTAREA_CLASS = "min-h-0 px-3 py-1.5 text-[13px] md:text-[13px]";
const SECTION_CLASS = "min-w-0 rounded-xl border bg-card px-3.5 pb-2.5 pt-1.5";
const SECTION_TITLE_CLASS = "py-1.5 font-heading text-sm font-semibold";

interface Props {
  form: TemplateForm;
  onChange: (patch: Partial<TemplateForm>) => void;
  catalog: RoleCatalog;
  /** A report_it template: the picker shows the description on its card, so it is required. */
  descriptionRequired?: boolean;
}

interface RowProps {
  label: ReactNode;
  /** The id of the single control the label names; rows with several controls use `labelId` instead. */
  htmlFor?: string;
  labelId?: string;
  children: ReactNode;
}

/** One compact row: a label column, then the control and, under it, the help line. */
function Row({ label, htmlFor, labelId, children }: RowProps) {
  return (
    <div className="grid grid-cols-1 items-start gap-x-3 gap-y-0.5 border-t py-1.5 first-of-type:border-t-0 sm:grid-cols-[120px_minmax(0,1fr)]">
      <Label id={labelId} htmlFor={htmlFor} className="pt-1.5 text-xs font-semibold">
        {label}
      </Label>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** The one-line explanation under a control. */
function Help({ children }: { children: ReactNode }) {
  return <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{children}</p>;
}

const required = <span className="text-destructive"> *</span>;

export function DetailsTab({ form, onChange, catalog, descriptionRequired = false }: Props) {
  const t = useTranslations("perfectDayAdmin");
  const each = form.fill_mode === "each_manager";

  const setName = (name: string) => {
    onChange({ name, ...(form.slugTouched ? {} : { slug: slugify(name, "-") }) });
  };

  return (
    <div className="grid items-start gap-3 lg:grid-cols-2">
      <section className={SECTION_CLASS} aria-labelledby="pd-about-title">
        <h2 id="pd-about-title" className={SECTION_TITLE_CLASS}>
          {t("details.sectionAbout")}
        </h2>
        <Row label={<>{t("details.name")}{required}</>} htmlFor="pd-name">
          <Input id="pd-name" className={INPUT_CLASS} value={form.name} onChange={(e) => setName(e.target.value)} />
        </Row>
        <Row label={<>{t("details.slug")}{required}</>} htmlFor="pd-slug">
          <Input id="pd-slug" dir="ltr" className={INPUT_CLASS} value={form.slug} onChange={(e) => onChange({ slug: e.target.value, slugTouched: true })} />
          <Help>{t("details.slugHint")}</Help>
        </Row>
        <Row label={t("details.category")} htmlFor="pd-category">
          <Select value={form.category} onValueChange={(v) => onChange({ category: v as TemplateCategory })}>
            <SelectTrigger id="pd-category" size="sm" className="w-full max-w-60 text-[13px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TEMPLATE_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {t(`category.${c}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Row>
        <Row label={<>{t("details.description")}{descriptionRequired && required}</>} htmlFor="pd-description">
          <Textarea id="pd-description" rows={2} className={TEXTAREA_CLASS} value={form.description} onChange={(e) => onChange({ description: e.target.value })} />
          {descriptionRequired && <Help>{t("details.descriptionHint")}</Help>}
        </Row>
        <div className="border-t py-1.5">
          <IconPicker value={form.icon} category={form.category} onChange={(icon) => onChange({ icon })} />
        </div>
        <Row label={t("details.tip")} htmlFor="pd-tip">
          <Textarea id="pd-tip" rows={2} className={TEXTAREA_CLASS} value={form.tip} onChange={(e) => onChange({ tip: e.target.value })} />
          <Help>{t("details.tipHint")}</Help>
        </Row>
      </section>

      <section className={SECTION_CLASS} aria-labelledby="pd-who-title">
        <h2 id="pd-who-title" className={SECTION_TITLE_CLASS}>
          {t("details.sectionWho")}
        </h2>

        <Row label={t("details.fillMode")} labelId="pd-fill-label">
          <div role="group" aria-labelledby="pd-fill-label" className="flex flex-wrap items-center gap-1.5">
            {FILL_MODES.map((mode) => {
              const selected = form.fill_mode === mode;
              const unavailable = mode === UNAVAILABLE_MODE && !selected;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={selected}
                  disabled={unavailable}
                  className={`h-7 rounded-md border px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:bg-muted/40 disabled:text-muted-foreground ${
                    selected ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent"
                  }`}
                  onClick={() => onChange({ fill_mode: mode })}
                >
                  {t(`details.mode.${mode}`)}
                </button>
              );
            })}
          </div>
          <Help>{t(`details.modeHelp.${form.fill_mode}`)}</Help>
          <Help>{t("details.shiftOwnerOff")}</Help>
        </Row>

        <Row label={<>{t("details.roles")}{each && required}</>} labelId="pd-roles-label">
          <div role="group" aria-labelledby="pd-roles-label">
            <RoleChipsPicker
              roles={form.roles}
              options={catalog.names}
              loading={catalog.isLoading}
              removable
              title={t("details.roles")}
              triggerLabel={t("rolePicker.add")}
              noneChosenText={t("rolePicker.noneYet")}
              onChange={(roles) => onChange({ roles })}
            />
          </div>
          <Help>{t(each ? "details.rolesHintEach" : "details.rolesHint")}</Help>
        </Row>

        <Row label={t("details.overseers")} labelId="pd-overseers-label">
          <div role="group" aria-labelledby="pd-overseers-label">
            <RoleChipsPicker
              roles={form.overseer_roles}
              options={catalog.names}
              loading={catalog.isLoading}
              removable
              title={t("details.overseers")}
              triggerLabel={t("rolePicker.add")}
              noneChosenText={t("rolePicker.noneYet")}
              onChange={(overseer_roles) => onChange({ overseer_roles })}
            />
          </div>
          <Help>{t("details.overseersHint")}</Help>
          <div className="mt-0.5 space-y-0.5">
            <RolesPageHint messageKey="details.overseersAll" />
            <RolePermissionNote roles={form.overseer_roles} anyOf={OVERSEER_PERMISSIONS} catalog={catalog} messageKey="details.overseerWarning" />
          </div>
        </Row>

        <Row label={t("details.staysOpen")} htmlFor="pd-stays-open">
          <div className="flex h-7 items-center gap-2 text-xs">
            <Checkbox id="pd-stays-open" checked={form.stays_open} onCheckedChange={(v) => onChange({ stays_open: v === true })} />
            <Label htmlFor="pd-stays-open" className="text-xs font-normal">
              {t("details.staysOpenCheck")}
            </Label>
          </div>
          <Help>{t(form.stays_open ? "details.staysOpenOn" : "details.staysOpenOff")}</Help>
        </Row>

        <Row label={t("details.active")} htmlFor="pd-active">
          <div className="flex h-7 items-center">
            <Switch id="pd-active" checked={form.is_active} onCheckedChange={(v) => onChange({ is_active: v })} />
          </div>
          <Help>{t("details.activeHint")}</Help>
        </Row>
      </section>
    </div>
  );
}
