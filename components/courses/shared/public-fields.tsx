"use client";

import { useId } from "react";
import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Switch } from "@/components/ui/switch";

/**
 * The two switches of a public course. The second only shows when the first is on.
 * `notice`: what turning it on will do (everyone is notified once), said before
 * the save because it cannot be undone.
 */
export function PublicFields({
  isPublic,
  inOrder,
  onPublicChange,
  onInOrderChange,
  disabled,
  notice,
  error,
}: {
  isPublic: boolean;
  inOrder: boolean;
  onPublicChange: (value: boolean) => void;
  onInOrderChange: (value: boolean) => void;
  disabled?: boolean;
  notice?: { text: string; warn?: boolean } | null;
  error?: string;
}) {
  const t = useTranslations("courses.publicFields");
  const publicId = useId();
  const orderId = useId();

  return (
    <div className="space-y-3 rounded-lg border p-3">
      <Row id={publicId} label={t("public")} hint={t("publicHint")} checked={isPublic} onChange={onPublicChange} disabled={disabled} />
      {isPublic && notice && (
        <p
          role="status"
          className={
            notice.warn
              ? "flex items-start gap-2 rounded-md bg-amber-500/10 px-2.5 py-2 text-xs text-amber-800 dark:text-amber-300"
              : "text-xs text-muted-foreground"
          }
        >
          {notice.warn && <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />}
          {notice.text}
        </p>
      )}
      {isPublic && (
        <div className="border-t pt-3">
          <Row id={orderId} label={t("inOrder")} hint={t("inOrderHint")} checked={inOrder} onChange={onInOrderChange} disabled={disabled} />
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function Row({
  id,
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0 space-y-0.5">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} aria-describedby={`${id}-hint`} />
    </div>
  );
}
