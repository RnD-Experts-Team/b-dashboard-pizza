"use client";

import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useDebrief } from "@/lib/hooks/use-debrief";
import type { StoreTasks } from "@/lib/hooks/use-store-tasks";
import { NOTEPAD_MAX_CHARS } from "@/lib/perfect-day/notepad";
import { PasteNoteButton } from "./paste-note-button";

interface DebriefFormProps {
  /** Store NUMBER. */
  store: string;
  tasks: Pick<StoreTasks, "tasks" | "nowMs">;
  submitLabel: string;
  onSaved: () => void;
  /** Shown once a save has failed. */
  whenFailed?: ReactNode;
}

/** The debrief's text, "Paste from notepad" and one button that saves it as the store's task. */
export function DebriefForm({ store, tasks, submitLabel, onSaved, whenFailed }: DebriefFormProps) {
  const t = useTranslations("perfectDay.debrief");
  const { text, setText, send, sending, error } = useDebrief(store, tasks);
  const submit = async () => {
    if (await send()) onSaved();
  };
  return (
    <div className="space-y-2">
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={NOTEPAD_MAX_CHARS}
        placeholder={t("placeholder")}
        aria-label={t("tab")}
        disabled={sending}
        className="h-40 resize-none border-border/60 text-xs leading-relaxed focus-visible:ring-1"
      />
      {error && (
        <p role="alert" className="text-[11px] text-destructive">
          {t("failed", { reason: error })} {whenFailed}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PasteNoteButton text={text} onPaste={setText} disabled={sending} />
        <Button type="button" size="sm" className="h-8 gap-1.5 px-3 text-[11px]" onClick={() => void submit()} disabled={sending || text.trim() === ""}>
          {sending && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}
