"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AlertCircle, ArrowLeft, Loader2, RefreshCw, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/layout/page-header";
import { perfectDayAdminService, PerfectDayError } from "@/lib/api/services/perfect-day-admin.service";
import { useRoleCatalog, useTaskTemplate, useTaskTemplates } from "@/lib/hooks/use-perfect-day-admin";
import type { TaskHelpItem } from "@/types/perfect-day-admin.types";
import { DetailsTab } from "./details-tab";
import { HelpTab } from "./help-tab";
import {
  emptyTemplateForm,
  groupTriggers,
  templateSnapshot,
  templateToForm,
  templateToInput,
  triggerToInput,
  triggerErrorsOf,
  triggersSnapshot,
  validateTemplate,
  validateTriggers,
  type Problem,
  type TemplateForm,
  type TriggerForm,
} from "./model";
import { StepsTab, type TemplateOption } from "./steps-tab";
import { TriggersTab } from "./triggers-tab";
import { TypesTab } from "./types-tab";
import { useErrorText } from "./use-error-text";

type TabKey = "details" | "steps" | "triggers" | "types" | "help";

/** Which tab a validation problem belongs to. */
function tabOf(problem: Problem): TabKey {
  if (problem.key.startsWith("trigger")) return "triggers";
  if (problem.key.startsWith("type")) return "types";
  if (problem.key.startsWith("step") || problem.key.startsWith("choice") || problem.key.startsWith("check")) return "steps";
  return "details";
}

interface SaveFailure {
  message: string;
  details: string[];
}

interface Props {
  /** null = a new template. */
  templateId: number | null;
}

export function TemplateEditor({ templateId }: Props) {
  const t = useTranslations("perfectDayAdmin");
  const errorText = useErrorText();
  const router = useRouter();
  const params = useParams();
  const locale = (params?.locale as string) || "en";
  const base = `/${locale}/dashboard/perfect-day`;

  const { data: loaded, isLoading, error: loadError, reload } = useTaskTemplate(templateId);
  const { data: allTemplates } = useTaskTemplates();
  const catalog = useRoleCatalog();

  const [chosenTab, setTab] = useState<TabKey>("details");
  const [form, setForm] = useState<TemplateForm>(emptyTemplateForm);
  const [baseline, setBaseline] = useState<string>(() => templateSnapshot(emptyTemplateForm()));
  const [rows, setRows] = useState<TriggerForm[]>([]);
  const [rowsBaseline, setRowsBaseline] = useState<string>(() => triggersSnapshot([]));
  const [help, setHelp] = useState<TaskHelpItem[]>([]);
  const [triggersLoading, setTriggersLoading] = useState(templateId !== null);
  const [triggersError, setTriggersError] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<number | null>(templateId);
  const [saving, setSaving] = useState(false);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [failure, setFailure] = useState<SaveFailure | null>(null);
  /** What the last save refused, by trigger row; cleared once the triggers are edited or saved again. */
  const [triggerErrors, setTriggerErrors] = useState<Record<number, string[]>>({});

  /* ── Hydrate from the server ── */

  const hydrate = useCallback((template: NonNullable<typeof loaded>, keepKeysFrom?: TemplateForm) => {
    const fresh = templateToForm(template);
    // Steps keep their React keys across a save, so the open/closed cards do not reset.
    const keep = keepKeysFrom && keepKeysFrom.steps.length === fresh.steps.length ? keepKeysFrom.steps : null;
    const keepTypes = keepKeysFrom && keepKeysFrom.report_types.length === fresh.report_types.length ? keepKeysFrom.report_types : null;
    const withSteps = keep ? { ...fresh, steps: fresh.steps.map((s, i) => ({ ...s, key: keep[i].key })) } : fresh;
    const next = keepTypes ? { ...withSteps, report_types: withSteps.report_types.map((r, i) => ({ ...r, key: keepTypes[i].key })) } : withSteps;
    setForm(next);
    setBaseline(templateSnapshot(next));
    setHelp(template.help);
  }, []);

  useEffect(() => {
    if (loaded) hydrate(loaded);
  }, [loaded, hydrate]);

  useEffect(() => {
    if (templateId === null) return;
    let cancelled = false;
    const run = async () => {
      setTriggersLoading(true);
      setTriggersError(null);
      try {
        const grouped = groupTriggers(await perfectDayAdminService.getTriggers(templateId));
        if (cancelled) return;
        setRows(grouped);
        setRowsBaseline(triggersSnapshot(grouped));
      } catch (err) {
        if (!cancelled) setTriggersError(errorText(err));
      } finally {
        if (!cancelled) setTriggersLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [templateId, errorText]);

  /* ── Dirty state ── */

  const templateDirty = useMemo(() => templateSnapshot(form) !== baseline, [form, baseline]);
  const triggersDirty = useMemo(() => triggersSnapshot(rows) !== rowsBaseline, [rows, rowsBaseline]);
  const dirty = templateDirty || triggersDirty;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const followUpOptions: TemplateOption[] = useMemo(
    () => allTemplates.filter((x) => !x.deleted_at && x.id !== savedId).map((x) => ({ id: x.id, name: x.name })),
    [allTemplates, savedId],
  );

  // Types belong to "Something happened": the tab shows the moment a report_it trigger is added.
  const hasReportIt = useMemo(() => rows.some((r) => r.type === "report_it"), [rows]);
  const tab: TabKey = chosenTab === "types" && !hasReportIt ? "details" : chosenTab;

  const patch = (partial: Partial<TemplateForm>) => setForm((f) => ({ ...f, ...partial }));

  /* ── Save: the one main action ── */

  const editRows = (next: TriggerForm[]) => {
    setRows(next);
    setTriggerErrors({});
  };

  const save = async () => {
    setFailure(null);
    setTriggerErrors({});
    const found = [...validateTemplate(form, hasReportIt), ...validateTriggers(rows)];
    setProblems(found);
    if (found.length > 0) {
      setTab(tabOf(found[0]));
      return;
    }

    setSaving(true);
    let id = savedId;
    try {
      if (id === null) {
        id = (await perfectDayAdminService.createTemplate(templateToInput(form))).id;
        setSavedId(id);
      } else if (templateDirty) {
        await perfectDayAdminService.updateTemplate(id, templateToInput(form));
      }

      // Triggers are replaced only when changed: a replace-all re-creates every row.
      if (triggersDirty || (templateId === null && rows.length > 0)) {
        await perfectDayAdminService.replaceTriggers(id, rows.map(triggerToInput));
        setRowsBaseline(triggersSnapshot(rows));
      }

      toast.success(t("editor.saved"));
      if (templateId === null) {
        router.replace(`${base}/templates/${id}`);
        return;
      }
      // Read back, so new steps carry their ids (help can then be attached to them).
      hydrate(await perfectDayAdminService.getTemplate(id), form);
    } catch (err) {
      const e = err instanceof PerfectDayError ? err : null;
      setFailure({ message: errorText(err), details: e?.details ?? [] });
      // A refused trigger (e.g. due before it shows) is shown on its own card.
      const refused = triggerErrorsOf(e?.fieldErrors ?? {});
      setTriggerErrors(refused);
      if (Object.keys(refused).length > 0) setTab("triggers");
    } finally {
      setSaving(false);
    }
  };

  /* ── Render ── */

  const backLink = (
    <Button asChild variant="ghost" size="sm">
      <Link href={`${base}/templates`}>
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {t("editor.back")}
      </Link>
    </Button>
  );

  if (templateId !== null && isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (templateId !== null && (loadError || !loaded)) {
    return (
      <div className="space-y-6">
        {backLink}
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center">
          <p className="text-sm text-destructive">{loadError ? errorText(loadError) : t("errors.notFound")}</p>
          <Button variant="outline" size="sm" onClick={reload}>
            <RefreshCw className="h-4 w-4" />
            {t("common.retry")}
          </Button>
        </div>
      </div>
    );
  }

  const problemCount = (key: TabKey) => problems.filter((p) => tabOf(p) === key).length;
  const tabLabel = (key: TabKey, count?: number) => {
    const bad = problemCount(key);
    return (
      <>
        {t(`editor.tabs.${key}`)}
        {count !== undefined && <span className="text-xs tabular-nums text-muted-foreground">{count}</span>}
        {bad > 0 && <span className="h-2 w-2 rounded-full bg-destructive" aria-label={t("editor.hasProblems")} />}
      </>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader title={form.name.trim() || t("editor.newTitle")} description={t("editor.description")}>
        {backLink}
        <Button onClick={() => void save()} disabled={saving || (savedId !== null && !dirty)}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {saving ? t("common.saving") : t("common.save")}
        </Button>
      </PageHeader>

      {(failure || problems.length > 0) && (
        <div role="alert" className="flex gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div className="space-y-1">
            {failure && (
              <>
                <p className="font-medium">{failure.message}</p>
                {failure.details.map((d) => (
                  <p key={d} className="text-muted-foreground">
                    {d}
                  </p>
                ))}
              </>
            )}
            {!failure && (
              <>
                <p className="font-medium">{t("editor.fixFirst")}</p>
                <ul className="list-disc ps-5 text-muted-foreground">
                  {problems.map((p, i) => (
                    <li key={`${p.key}-${i}`}>{t(`validation.${p.key}`, p.values)}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)}>
        <div className="-mx-1 overflow-x-auto px-1">
          <TabsList className="h-auto w-max flex-nowrap gap-1 p-1">
            <TabsTrigger value="details">{tabLabel("details")}</TabsTrigger>
            <TabsTrigger value="steps">{tabLabel("steps", form.steps.length)}</TabsTrigger>
            <TabsTrigger value="triggers">{tabLabel("triggers", rows.length)}</TabsTrigger>
            {hasReportIt && <TabsTrigger value="types">{tabLabel("types", form.report_types.length)}</TabsTrigger>}
            <TabsTrigger value="help">{tabLabel("help", help.length)}</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="details" className="pt-4">
          <DetailsTab form={form} onChange={patch} catalog={catalog} descriptionRequired={hasReportIt} />
        </TabsContent>
        <TabsContent value="steps" className="pt-4">
          <StepsTab steps={form.steps} onChange={(steps) => patch({ steps })} templates={followUpOptions} />
        </TabsContent>
        <TabsContent value="triggers" className="pt-4">
          <TriggersTab templateId={savedId} rows={rows} onChange={editRows} isLoading={triggersLoading} loadError={triggersError} errors={triggerErrors} />
        </TabsContent>
        {hasReportIt && (
          <TabsContent value="types" className="pt-4">
            <TypesTab types={form.report_types} onChange={(report_types) => patch({ report_types })} catalog={catalog} />
          </TabsContent>
        )}
        <TabsContent value="help" className="pt-4">
          <HelpTab templateId={savedId} steps={form.steps} items={help} onItemsChange={setHelp} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
