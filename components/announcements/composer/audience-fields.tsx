"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { Check, Loader2, Lock, RefreshCw, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  RECIPIENTS_MAX,
  addRecipient,
  removeRecipient,
} from "@/lib/announcements/audience";
import { describeAnnouncementError } from "@/lib/announcements/errors";
import { AudienceRoles } from "./audience-roles";
import { useMentionSearch } from "@/lib/hooks/use-mention-search";
import type { RecipientsStatus } from "@/lib/hooks/use-announcement-recipients";
import type { AnnouncementAudience, AnnouncementMention } from "@/types/announcement.types";

export interface AudienceFieldsProps {
  audience: AnnouncementAudience;
  /** The people picked: the author is never among them. */
  recipients: AnnouncementMention[];
  /** "By role": the role names ticked, and the store codes ticked (none = all stores). */
  roles: string[];
  storeIds: string[];
  /** "Include me": is the author one of the recipients (people and role posts)? */
  includeAuthor: boolean;
  onChange: (patch: {
    audience?: AnnouncementAudience;
    recipients?: AnnouncementMention[];
    roles?: string[];
    storeIds?: string[];
    includeAuthor?: boolean;
  }) => void;
  /** The author's id: left out of every search, because the server adds them on its own. */
  authorId: number | null;
  /** A Courses post: the audience is shown and never changed. */
  locked?: boolean;
  /** How many people the stored post reaches (the locked line says it). */
  storedCount?: number;
  /** Edit of a "specific people" post: are the names here yet? `retry` asks again. */
  names?: { status: RecipientsStatus; retry: () => void } | null;
  /** Our own check after a save was tried, or the server's `recipient_user_ids` / `audience` message. */
  error?: string | null;
  disabled?: boolean;
}

function Initial({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold uppercase"
    >
      {name.trim().charAt(0) || "?"}
    </span>
  );
}

/**
 * "Who can see it?" in the composer: Everyone, By role (roles + optional stores, in
 * `audience-roles.tsx`), or Specific people — a search
 * (the same one the @ picker uses) that adds chips. Only the people picked, and
 * the author, can see the post; the author is added by the server, so they
 * never appear here. On an edit the names come from `/recipients`; until they
 * are here (or when they failed) the list is read-only, because a save sends
 * the FULL list and a partial one would take access away from the rest.
 */
export function AudienceFields({
  audience,
  recipients,
  roles,
  storeIds,
  includeAuthor,
  onChange,
  authorId,
  locked = false,
  storedCount = 0,
  names = null,
  error,
  disabled = false,
}: AudienceFieldsProps) {
  const t = useTranslations("announcements.composer.audience");
  const tAll = useTranslations("announcements");
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;
  const [query, setQuery] = useState("");

  const namesLoading = names?.status === "loading";
  const namesFailed = names?.status === "error";
  const pickerDisabled = disabled || namesLoading || namesFailed;
  const search = useMentionSearch(audience === "users" && !pickerDisabled ? query : null);
  const results = search.results.filter((person) => person.id !== authorId);
  const pickedIds = new Set(recipients.map((p) => p.id));
  const full = recipients.length >= RECIPIENTS_MAX;
  const errorId = id("error");

  if (locked) {
    return (
      <div className="flex items-start gap-3 rounded-lg border bg-muted/40 p-3">
        <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium">{t("lockedTitle")}</p>
          <p className="text-xs text-muted-foreground">
            {audience === "users"
              ? t("lockedUsers", { count: storedCount })
              : audience === "roles"
                ? t("lockedRoles", { count: storedCount })
                : t("lockedEveryone")}
            {" · "}
            {t("lockedHint")}
          </p>
        </div>
      </div>
    );
  }

  const options: { value: AnnouncementAudience; label: string; hint: string }[] = [
    { value: "everyone", label: t("everyone"), hint: t("everyoneHint") },
    { value: "users", label: t("users"), hint: t("usersHint") },
    { value: "roles", label: t("roles"), hint: t("rolesHint") },
  ];

  const choose = (next: AnnouncementAudience) => {
    if (next !== audience) onChange({ audience: next });
  };

  const onRadioKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const forward = event.key === "ArrowRight" || event.key === "ArrowDown";
    const back = event.key === "ArrowLeft" || event.key === "ArrowUp";
    if (!forward && !back) return;
    event.preventDefault();
    // Arrow keys walk the options in order and wrap around, like any radio group.
    const order = options.map((o) => o.value);
    const at = order.indexOf(audience);
    const next = order[(at + (forward ? 1 : order.length - 1)) % order.length];
    choose(next);
    document.getElementById(id(next))?.focus();
  };

  const toggle = (person: AnnouncementMention) => {
    onChange({
      recipients: pickedIds.has(person.id)
        ? removeRecipient(recipients, person.id)
        : addRecipient(recipients, person, authorId),
    });
  };

  const trimmed = query.trim();

  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label={t("label")} className="grid gap-2 sm:grid-cols-3">
        {options.map((option) => {
          const checked = audience === option.value;
          return (
            <button
              key={option.value}
              id={id(option.value)}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              disabled={disabled}
              onClick={() => choose(option.value)}
              onKeyDown={onRadioKey}
              className={cn(
                "flex items-start gap-2.5 rounded-lg border p-3 text-start transition-colors",
                "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
                "disabled:cursor-not-allowed disabled:opacity-60",
                checked ? "border-foreground/40 bg-muted/60" : "hover:bg-muted/40",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border",
                  checked ? "border-foreground bg-foreground text-background" : "border-input",
                )}
              >
                {checked && <Check className="size-2.5" />}
              </span>
              <span className="min-w-0 space-y-0.5">
                <span className="block text-sm font-medium">{option.label}</span>
                <span className="block text-xs text-muted-foreground">{option.hint}</span>
              </span>
            </button>
          );
        })}
      </div>

      {audience === "roles" && (
        <AudienceRoles roles={roles} storeIds={storeIds} onChange={onChange} disabled={disabled} invalid={!!error} />
      )}

      {audience === "users" && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor={id("search")}>{t("search")}</Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                id={id("search")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  // Enter adds the first person who is not in yet, so the search works without the mouse.
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  const first = results.find((p) => !pickedIds.has(p.id));
                  if (first && search.status === "ready") toggle(first);
                }}
                placeholder={t("placeholder")}
                autoComplete="off"
                disabled={pickerDisabled || full}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                className="ps-8"
              />
            </div>

            {namesLoading && (
              <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
                <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
                {t("loadingNames")}
              </p>
            )}
            {namesFailed && (
              <div className="flex flex-wrap items-center gap-2 text-xs" role="alert">
                <span className="text-destructive">{t("namesError")}</span>
                <Button type="button" variant="outline" size="sm" className="h-7 gap-1.5" onClick={names?.retry}>
                  <RefreshCw className="size-3" aria-hidden />
                  {t("retry")}
                </Button>
              </div>
            )}
          </div>

          {!pickerDisabled && !full && trimmed !== "" && (
            <div className="overflow-hidden rounded-lg border">
              {search.status === "error" && search.error ? (
                <p role="alert" className="px-3 py-2 text-xs break-words text-destructive">
                  {search.error.kind === "forbidden" ? t("searchForbidden") : describeAnnouncementError(search.error, tAll)}
                </p>
              ) : search.status === "loading" && results.length === 0 ? (
                <p className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
                  {t("searching")}
                </p>
              ) : results.length === 0 ? (
                <p className="px-3 py-2 text-xs text-muted-foreground">{t("noMatch", { query: trimmed })}</p>
              ) : (
                <ul className="max-h-56 divide-y overflow-y-auto overscroll-contain">
                  {results.map((person) => {
                    const picked = pickedIds.has(person.id);
                    return (
                      <li key={person.id}>
                        <button
                          type="button"
                          aria-pressed={picked}
                          onClick={() => toggle(person)}
                          className="flex w-full min-w-0 items-center gap-2 px-3 py-1.5 text-start text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                        >
                          <Initial name={person.name} />
                          <span className="min-w-0 flex-1 truncate">{person.name}</span>
                          {picked && (
                            <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                              <Check className="size-3.5" aria-hidden />
                              {t("added")}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {namesLoading ? (
            <div className="flex flex-wrap gap-1.5" aria-hidden>
              {[0, 1, 2].map((n) => (
                <Skeleton key={n} className="h-7 w-24 rounded-full" />
              ))}
            </div>
          ) : (
            recipients.length > 0 && (
              <ul
                aria-label={t("picked")}
                className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto overscroll-contain"
              >
                {recipients.map((person) => (
                  <li
                    key={person.id}
                    className="flex min-w-0 max-w-full items-center gap-1.5 rounded-full border bg-muted/50 py-0.5 ps-1 pe-0.5 text-xs"
                  >
                    <Initial name={person.name} />
                    <span className="min-w-0 truncate">{person.name}</span>
                    <button
                      type="button"
                      disabled={pickerDisabled}
                      aria-label={t("remove", { name: person.name })}
                      onClick={() => onChange({ recipients: removeRecipient(recipients, person.id) })}
                      className="flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none disabled:opacity-50"
                    >
                      <X className="size-3" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )
          )}

          {/* "0 people picked" would be wrong while the real list is still on its way (or failed to come). */}
          {!namesLoading && !namesFailed && (
            <p className="text-xs text-muted-foreground tabular-nums">
              {full ? t("limitReached", { max: RECIPIENTS_MAX }) : t("count", { count: recipients.length, max: RECIPIENTS_MAX })}
            </p>
          )}
        </div>
      )}

      {/* Every audience has it (Everyone too, backend update 2026-12-29); only a Courses post, which returned above, does not. */}
      <label
        htmlFor={id("include")}
        className={cn(
          "flex items-start gap-2.5 rounded-lg border p-3 text-sm",
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-muted/40",
        )}
      >
        <Checkbox
          id={id("include")}
          checked={includeAuthor}
          disabled={disabled}
          onCheckedChange={(value) => onChange({ includeAuthor: value === true })}
          className="mt-0.5"
        />
        <span className="min-w-0 space-y-0.5">
          <span className="block font-medium">{t("includeMe")}</span>
          {!includeAuthor && <span className="block text-xs text-muted-foreground">{t("includeMeOff")}</span>}
        </span>
      </label>

      {error && (
        <p id={errorId} role="alert" className="text-xs break-words text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
