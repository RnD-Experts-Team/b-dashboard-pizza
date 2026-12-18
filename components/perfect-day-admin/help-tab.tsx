"use client";

import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { FileText, Image as ImageIcon, Link2, Loader2, Plus, Trash2, Video, type LucideIcon } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { perfectDayAdminService } from "@/lib/api/services/perfect-day-admin.service";
import { HELP_KINDS, type HelpKind, type TaskHelpItem } from "@/types/perfect-day-admin.types";
import type { StepForm } from "./model";
import { useErrorText } from "./use-error-text";
import { OverflowText } from "@/components/perfect-day/overflow-text";

const WHOLE_TEMPLATE = "template";

const KIND_ICON: Record<HelpKind, LucideIcon> = {
  link: Link2,
  image: ImageIcon,
  video: Video,
  file: FileText,
};

const FILE_ACCEPT: Record<HelpKind, string> = {
  link: "",
  image: "image/*",
  video: "video/*",
  file: "application/pdf,image/*,video/*",
};

interface Props {
  /** null until the template is saved: help is attached to a saved template. */
  templateId: number | null;
  steps: StepForm[];
  items: TaskHelpItem[];
  onItemsChange: (items: TaskHelpItem[]) => void;
}

export function HelpTab({ templateId, steps, items, onItemsChange }: Props) {
  const t = useTranslations("perfectDayAdmin");
  const errorText = useErrorText();
  const fileRef = useRef<HTMLInputElement>(null);

  const [scope, setScope] = useState<string>(WHOLE_TEMPLATE);
  const [kind, setKind] = useState<HelpKind>("link");
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [toDelete, setToDelete] = useState<TaskHelpItem | null>(null);

  const savedSteps = useMemo(() => steps.filter((s) => s.id !== undefined), [steps]);
  const stepId = scope === WHOLE_TEMPLATE ? null : Number(scope);
  const scopeItems = items.filter((i) => i.step_id === stepId);
  const hasUnsavedSteps = savedSteps.length < steps.length;

  if (templateId === null) {
    return <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">{t("help.saveFirst")}</div>;
  }

  const isLink = kind === "link";
  const canAdd = label.trim() !== "" && (isLink ? url.trim() !== "" : url.trim() !== "" || file !== null);

  const resetForm = () => {
    setLabel("");
    setUrl("");
    setFile(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const add = async () => {
    setUploading(true);
    try {
      const item = await perfectDayAdminService.addHelp(templateId, {
        kind,
        label: label.trim(),
        url: url.trim() || undefined,
        file: file ?? undefined,
        stepId,
      });
      onItemsChange([...items, item]);
      resetForm();
      toast.success(t("help.added"));
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setUploading(false);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    const target = toDelete;
    try {
      await perfectDayAdminService.deleteHelp(target.id);
      onItemsChange(items.filter((i) => i.id !== target.id));
      setToDelete(null);
      toast.success(t("help.removed"));
    } catch (err) {
      toast.error(errorText(err));
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{t("help.intro")}</p>

      <div className="space-y-2 sm:max-w-sm">
        <Label htmlFor="pd-help-scope">{t("help.appliesTo")}</Label>
        <Select value={scope} onValueChange={setScope}>
          <SelectTrigger id="pd-help-scope">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={WHOLE_TEMPLATE}>{t("help.wholeTemplate")}</SelectItem>
            {savedSteps.map((s) => (
              <SelectItem key={s.key} value={String(s.id)}>
                {`${steps.indexOf(s) + 1}. ${s.title.trim() || t("steps.untitled")}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {hasUnsavedSteps && <p className="text-xs text-muted-foreground">{t("help.unsavedSteps")}</p>}
      </div>

      {/* Existing items, bounded */}
      <div className="max-h-80 divide-y overflow-y-auto rounded-md border">
        {scopeItems.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">{t("help.empty")}</p>}
        {scopeItems.map((item) => {
          const Icon = KIND_ICON[item.kind] ?? FileText;
          return (
            <div key={item.id} className="flex items-center gap-3 p-3">
              <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <OverflowText as="p" className="truncate text-sm font-medium">
                  {item.label}
                </OverflowText>
                {item.url && (
                  <a href={item.url} target="_blank" rel="noreferrer" dir="ltr" className="block text-xs text-muted-foreground underline-offset-2 hover:underline">
                    <OverflowText className="block truncate">{item.url}</OverflowText>
                  </a>
                )}
              </div>
              <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => setToDelete(item)} aria-label={t("help.remove")}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          );
        })}
      </div>

      {/* Add one */}
      <div className="space-y-3 rounded-md border bg-muted/30 p-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-2">
            <Label htmlFor="pd-help-kind">{t("help.kind")}</Label>
            <Select
              value={kind}
              onValueChange={(v) => {
                setKind(v as HelpKind);
                setFile(null);
                if (fileRef.current) fileRef.current.value = "";
              }}
            >
              <SelectTrigger id="pd-help-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HELP_KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {t(`helpKind.${k}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="pd-help-label">{t("help.label")}</Label>
            <Input id="pd-help-label" value={label} onChange={(e) => setLabel(e.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="pd-help-url">{isLink ? t("help.url") : t("help.urlOptional")}</Label>
            <Input id="pd-help-url" type="url" dir="ltr" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
          </div>
          {!isLink && (
            <div className="space-y-2">
              <Label htmlFor="pd-help-file">{t("help.file")}</Label>
              <Input id="pd-help-file" ref={fileRef} type="file" accept={FILE_ACCEPT[kind]} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </div>
          )}
        </div>
        <Button type="button" variant="outline" disabled={!canAdd || uploading} onClick={() => void add()}>
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {uploading ? t("help.uploading") : t("help.add")}
        </Button>
      </div>

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("help.removeTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("help.removeBody", { label: toDelete?.label ?? "" })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void remove()}>{t("common.delete")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
