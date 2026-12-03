"use client";

import { useEffect, useId, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Check, Loader2, Lock, Users, Vote } from "lucide-react";
import { RadioGroup } from "radix-ui";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { describeAnnouncementError, type AnnouncementError } from "@/lib/announcements/errors";
import { choiceHint } from "@/lib/announcements/poll-form";
import { useAnnouncementStore } from "@/lib/store/announcement.store";
import type { AnnouncementPoll } from "@/types/announcement.types";

// The voters list only loads when someone opens it.
const PollVotersDialog = dynamic(() => import("./poll-voters-dialog").then((m) => m.PollVotersDialog), {
  ssr: false,
});

export interface PollCardProps {
  /** The post the poll belongs to (votes go to `/announcements/:id/poll/vote`). */
  announcementId: number;
  poll: AnnouncementPoll;
  /** The composer's preview: drawn, never sent. */
  preview?: boolean;
  className?: string;
  /**
   * The server refused the vote for good (422: closed / not allowed, 403).
   * The popup uses it so a poll nobody can answer never keeps "Got it" locked.
   */
  onVoteRejected?: () => void;
}

function sameIds(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(a);
  return b.every((id) => set.has(id));
}

/**
 * One post's poll: radios (single choice) or checkboxes (capped at
 * `max_choices`), Vote / Change vote / Remove vote, and the results as bars
 * when this user may see them. The poll the server sends back after every
 * vote replaces this one; nothing is recounted here.
 */
export function PollCard({ announcementId, poll, preview = false, className, onVoteRejected }: PollCardProps) {
  const t = useTranslations("announcements.poll");
  const tErrors = useTranslations("announcements");
  const locale = useLocale();
  const uid = useId();

  const vote = useAnnouncementStore((s) => s.vote);
  const removeVote = useAnnouncementStore((s) => s.removeVote);
  const pending = useAnnouncementStore((s) => !!s.pollPending[announcementId]);

  const mine = poll.my_option_ids;
  const mineKey = mine.join(",");
  const [selected, setSelected] = useState<number[]>(mine);
  const [error, setError] = useState<AnnouncementError | null>(null);
  const [votersOpen, setVotersOpen] = useState(false);

  // A new answer from the server (or another tab's vote) resets the choice.
  useEffect(() => {
    setSelected(mineKey ? mineKey.split(",").map(Number) : []);
  }, [mineKey]);

  const hasVoted = mine.length > 0;
  const multiple = poll.allow_multiple;
  const max = poll.max_choices;
  const min = poll.min_choices;
  const final = hasVoted && !poll.allow_vote_change;
  const locked = preview || poll.is_closed || final;
  const changed = !sameIds(selected, mine);
  const enough = selected.length >= min && (max === null || selected.length <= max);
  const canSubmit = !locked && !pending && changed && enough;
  const canRemove = !preview && hasVoted && poll.allow_vote_change && !poll.is_closed;
  // Before a vote: "Vote" is always there (disabled until enough is picked).
  // After one: "Change vote" appears only once a different pick is made, and
  // leaves again if the old pick is chosen back. It stays while the request runs.
  const showSubmit = !locked && (!hasVoted || changed || pending);

  const hint = choiceHint(min, max);
  const total = poll.total_voters;
  const number = new Intl.NumberFormat(locale);
  const closesAt = poll.closes_at ? new Date(poll.closes_at) : null;
  const closesText =
    closesAt && !Number.isNaN(closesAt.getTime())
      ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(closesAt)
      : null;

  const hiddenLine = useMemo(() => {
    if (poll.can_see_results) return null;
    if (poll.show_results) return t("resultsAfterVote");
    if (poll.closes_at) return t("resultsWhenClosed");
    return t("resultsPrivate");
  }, [poll.can_see_results, poll.show_results, poll.closes_at, t]);

  const toggle = (id: number, checked: boolean) => {
    setError(null);
    setSelected((current) => {
      if (!checked) return current.filter((x) => x !== id);
      if (current.includes(id)) return current;
      if (max !== null && current.length >= max) return current;
      return [...current, id];
    });
  };

  const submit = async () => {
    if (!canSubmit) return;
    setError(null);
    const result = await vote(announcementId, selected);
    if (!result.ok) {
      setError(result.error);
      if (result.error.kind === "validation" || result.error.kind === "forbidden") onVoteRejected?.();
    }
  };

  const remove = async () => {
    if (!canRemove || pending) return;
    setError(null);
    const result = await removeVote(announcementId);
    if (!result.ok) setError(result.error);
  };

  const errorText = error
    ? (error.fieldErrors.option_ids?.[0] ??
      error.fieldErrors["option_ids.0"]?.[0] ??
      (error.kind === "notFound" ? t("removed") : describeAnnouncementError(error, tErrors)))
    : null;

  const option = (o: AnnouncementPoll["options"][number]) => {
    const isMine = mine.includes(o.id);
    const isSelected = selected.includes(o.id);
    const count = o.votes_count;
    const percent =
      poll.can_see_results && count !== null && total ? Math.round((count / total) * 100) : 0;
    const inputId = `${uid}-opt-${o.id}`;
    const atMax = multiple && max !== null && selected.length >= max && !isSelected;

    return (
      <li key={o.id} className="relative">
        <label
          htmlFor={inputId}
          className={cn(
            "relative flex min-h-10 min-w-0 items-center gap-3 overflow-hidden rounded-lg border bg-background/60 px-3 py-2 text-sm transition-colors",
            !locked && !atMax && "cursor-pointer hover:bg-muted/60",
            isSelected && !locked && "border-foreground/40",
            (locked || atMax) && "cursor-default",
          )}
        >
          {/* The result bar sits behind the text. */}
          {poll.can_see_results && (
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-y-0 start-0 transition-[width] duration-500 ease-out motion-reduce:transition-none",
                isMine ? "bg-primary/15" : "bg-foreground/[0.06]",
              )}
              style={{ width: `${Math.min(100, percent)}%` }}
            />
          )}

          <span className="relative shrink-0">
            {multiple ? (
              <Checkbox
                id={inputId}
                checked={isSelected}
                disabled={locked || pending || atMax}
                onCheckedChange={(value) => toggle(o.id, value === true)}
              />
            ) : (
              <RadioGroup.Item
                id={inputId}
                value={String(o.id)}
                disabled={locked || pending}
                className="flex size-4 items-center justify-center rounded-full border border-input shadow-xs outline-none transition-shadow focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-primary dark:bg-input/30"
              >
                <RadioGroup.Indicator className="size-2 rounded-full bg-primary" />
              </RadioGroup.Item>
            )}
          </span>

          <span className="relative min-w-0 flex-1 break-words [overflow-wrap:anywhere]">
            {o.label}
            {isMine && (
              <span className="ms-1.5 inline-flex translate-y-px items-center text-primary" title={t("yourChoice")}>
                <Check className="size-3.5" aria-hidden />
                <span className="sr-only">{t("yourChoice")}</span>
              </span>
            )}
          </span>

          {poll.can_see_results && count !== null && (
            <span className="relative shrink-0 text-end text-xs tabular-nums text-muted-foreground">
              <span className="font-semibold text-foreground">{percent}%</span>
              <span className="ms-1.5 hidden sm:inline">({number.format(count)})</span>
            </span>
          )}
        </label>
      </li>
    );
  };

  const list = (
    <ul className="space-y-2" aria-describedby={`${uid}-hint`}>
      {poll.options.map(option)}
    </ul>
  );

  return (
    <section
      data-slot="poll-card"
      aria-labelledby={`${uid}-q`}
      className={cn("min-w-0 space-y-3 rounded-xl border bg-muted/30 p-3 sm:p-4", className)}
    >
      <div className="flex min-w-0 items-start gap-2">
        <Vote className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 id={`${uid}-q`} className="font-heading text-sm font-semibold break-words [overflow-wrap:anywhere]">
            {poll.question}
          </h3>
          <p id={`${uid}-hint`} className="mt-0.5 text-xs text-muted-foreground">
            {poll.is_closed ? t("closed") : t(`hint.${hint.key}`, hint.values)}
          </p>
        </div>
      </div>

      {multiple ? (
        <div role="group" aria-labelledby={`${uid}-q`}>
          {list}
        </div>
      ) : (
        <RadioGroup.Root
          value={selected[0] !== undefined ? String(selected[0]) : ""}
          onValueChange={(value) => {
            setError(null);
            setSelected(value ? [Number(value)] : []);
          }}
          disabled={locked || pending}
          aria-labelledby={`${uid}-q`}
        >
          {list}
        </RadioGroup.Root>
      )}

      {hiddenLine && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="size-3.5 shrink-0" aria-hidden />
          {hiddenLine}
        </p>
      )}

      {errorText && (
        <p role="alert" className="text-xs break-words text-destructive">
          {errorText}
        </p>
      )}

      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
        <p className="min-w-0 flex-1 text-xs text-muted-foreground">
          {total !== null && <span className="tabular-nums">{t("votes", { count: total })}</span>}
          {total !== null && (closesText || poll.is_closed) && <span aria-hidden> · </span>}
          {poll.is_closed ? (
            <span>{t("closed")}</span>
          ) : (
            closesText && <span>{t("closes", { date: closesText })}</span>
          )}
          {final && !poll.is_closed && (
            <span className="block">{t("final")}</span>
          )}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {poll.show_voters && poll.can_see_results && !preview && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={() => setVotersOpen(true)}
            >
              <Users className="size-3.5" aria-hidden />
              {t("seeVoters")}
            </Button>
          )}
          {canRemove && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 text-xs text-muted-foreground"
              disabled={pending}
              onClick={() => void remove()}
            >
              {t("removeVote")}
            </Button>
          )}
          {showSubmit && (
            <Button
              type="button"
              size="sm"
              className={cn(
                "h-8 gap-1.5 text-xs",
                hasVoted && "animate-in fade-in-0 zoom-in-95 duration-200 motion-reduce:animate-none",
              )}
              disabled={!canSubmit}
              onClick={() => void submit()}
            >
              {pending && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />}
              {hasVoted ? t("changeVote") : t("vote")}
            </Button>
          )}
        </div>
      </div>

      {votersOpen && (
        <PollVotersDialog
          announcementId={announcementId}
          poll={poll}
          open={votersOpen}
          onOpenChange={setVotersOpen}
        />
      )}
    </section>
  );
}
