"use client";

import { ClipboardPaste } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { withNote } from "@/lib/perfect-day/debrief";
import { loadNote } from "@/lib/perfect-day/notepad";

/** Puts the floating panel's notepad text into the debrief, after whatever is already written. */
export function PasteNoteButton({ text, onPaste, disabled }: { text: string; onPaste: (text: string) => void; disabled?: boolean }) {
  const t = useTranslations("perfectDay.debrief");
  const paste = () => {
    const note = loadNote();
    if (note.trim() === "") toast.info(t("noteEmpty"));
    else onPaste(withNote(text, note));
  };
  return (
    <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 px-2.5 text-[11px]" onClick={paste} disabled={disabled}>
      <ClipboardPaste className="size-3.5" aria-hidden="true" />
      {t("paste")}
    </Button>
  );
}
