import type { AnnouncementPoll, PollPayload } from "@/types/announcement.types";
import { localInputToIso, toLocalInputValue } from "./payload";

/**
 * The poll part of the composer, as pure data: the form's shape, the checks
 * that mirror the server's 422s, and the create / update payloads (an update
 * sends only the poll keys that changed).
 */

export const POLL_QUESTION_MAX = 500;
export const POLL_OPTION_MAX = 200;
export const POLL_OPTIONS_MIN = 2;
export const POLL_OPTIONS_MAX = 10;

export interface PollOptionDraft {
  /** Stable React key; never sent. */
  key: string;
  label: string;
}

export interface PollFormState {
  question: string;
  options: PollOptionDraft[];
  /** Number inputs keep text; "" = the default (min 1 / max no limit). */
  minChoices: string;
  maxChoices: string;
  showResults: boolean;
  showResultsBeforeVote: boolean;
  showVoters: boolean;
  allowVoteChange: boolean;
  /** datetime-local value, or "" = never closes. */
  closesAt: string;
}

let keySeq = 0;
export function newOptionKey(): string {
  keySeq += 1;
  return `opt-${keySeq}`;
}

/** A new poll: two empty options, single choice, results after voting. */
export function newPollForm(): PollFormState {
  return {
    question: "",
    options: [
      { key: newOptionKey(), label: "" },
      { key: newOptionKey(), label: "" },
    ],
    minChoices: "1",
    maxChoices: "1",
    showResults: true,
    showResultsBeforeVote: false,
    showVoters: false,
    allowVoteChange: true,
    closesAt: "",
  };
}

export function pollFormFromPoll(poll: AnnouncementPoll): PollFormState {
  return {
    question: poll.question,
    options: poll.options.map((o) => ({ key: `opt-id-${o.id}`, label: o.label })),
    minChoices: String(poll.min_choices),
    maxChoices: poll.max_choices === null ? "" : String(poll.max_choices),
    showResults: poll.show_results,
    showResultsBeforeVote: poll.show_results && poll.show_results_before_vote,
    showVoters: poll.show_voters,
    allowVoteChange: poll.allow_vote_change,
    closesAt: toLocalInputValue(poll.closes_at),
  };
}

/** A whole number ≥ 1 from an input, or NaN. "" gives `fallback`. */
function wholeNumber(value: string, fallback: number | null): number | null {
  const text = value.trim();
  if (text === "") return fallback;
  return /^\d{1,3}$/.test(text) ? Number(text) : Number.NaN;
}

export function pollMinChoices(form: PollFormState): number {
  const n = wholeNumber(form.minChoices, 1);
  return n === null || Number.isNaN(n) ? 1 : n;
}

/** null = no limit. */
export function pollMaxChoices(form: PollFormState): number | null {
  const n = wholeNumber(form.maxChoices, null);
  return n === null || Number.isNaN(n) ? null : n;
}

function labels(form: PollFormState): string[] {
  return form.options.map((o) => o.label.trim());
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Checks                                                                    */
/* ────────────────────────────────────────────────────────────────────────── */

export type PollArea = "question" | "options" | "choices" | "results" | "closes_at";

export type PollProblemCode =
  | "questionRequired"
  | "optionsTooFew"
  | "optionsTooMany"
  | "optionEmpty"
  | "optionDuplicate"
  | "minInvalid"
  | "maxInvalid"
  | "minOverMax"
  | "choicesOverOptions"
  | "beforeVoteNeedsResults"
  | "closesInPast";

export interface PollProblem {
  area: PollArea;
  code: PollProblemCode;
  /** For an option problem: which one (0-based). */
  index?: number;
}

/**
 * Every problem the server would refuse with a 422, in screen order. Lengths
 * are capped by the inputs themselves. `optionsLocked` (someone already voted)
 * skips the option checks: options can't be sent then anyway.
 */
export function pollProblems(
  form: PollFormState,
  { optionsLocked = false, now = Date.now() }: { optionsLocked?: boolean; now?: number } = {},
): PollProblem[] {
  const problems: PollProblem[] = [];
  if (!form.question.trim()) problems.push({ area: "question", code: "questionRequired" });

  const list = labels(form);
  if (!optionsLocked) {
    if (list.length < POLL_OPTIONS_MIN) problems.push({ area: "options", code: "optionsTooFew" });
    else if (list.length > POLL_OPTIONS_MAX) problems.push({ area: "options", code: "optionsTooMany" });
    const seen = new Map<string, number>();
    list.forEach((label, index) => {
      if (!label) {
        problems.push({ area: "options", code: "optionEmpty", index });
        return;
      }
      const key = label.toLocaleLowerCase();
      if (seen.has(key)) problems.push({ area: "options", code: "optionDuplicate", index });
      else seen.set(key, index);
    });
  }

  const min = wholeNumber(form.minChoices, 1);
  const max = wholeNumber(form.maxChoices, null);
  if (min === null || Number.isNaN(min) || min < 1) {
    problems.push({ area: "choices", code: "minInvalid" });
  } else if (max !== null && (Number.isNaN(max) || max < 1)) {
    problems.push({ area: "choices", code: "maxInvalid" });
  } else if (max !== null && min > max) {
    problems.push({ area: "choices", code: "minOverMax" });
  } else if (min > list.length || (max !== null && max > list.length)) {
    problems.push({ area: "choices", code: "choicesOverOptions" });
  }

  if (form.showResultsBeforeVote && !form.showResults) {
    problems.push({ area: "results", code: "beforeVoteNeedsResults" });
  }

  const closes = localInputToIso(form.closesAt);
  if (closes && Date.parse(closes) <= now) problems.push({ area: "closes_at", code: "closesInPast" });

  return problems;
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  Payloads                                                                  */
/* ────────────────────────────────────────────────────────────────────────── */

export function buildPollCreate(form: PollFormState): PollPayload {
  return {
    question: form.question.trim(),
    options: labels(form),
    min_choices: pollMinChoices(form),
    max_choices: pollMaxChoices(form),
    show_results: form.showResults,
    // The server refuses "before voting" without results.
    show_results_before_vote: form.showResults && form.showResultsBeforeVote,
    show_voters: form.showVoters,
    allow_vote_change: form.allowVoteChange,
    closes_at: localInputToIso(form.closesAt),
  };
}

function minute(iso: string | null): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : Math.floor(t / 60_000);
}

/**
 * What to send for the poll on update:
 *  - `undefined`: nothing changed, leave the key out;
 *  - `null`: remove the poll (and its votes);
 *  - an object: a new poll in full, or only the changed keys of the existing one.
 * `optionsLocked`: someone voted, so options are never sent (the server would 422).
 */
export function buildPollUpdate(
  original: AnnouncementPoll | null,
  form: PollFormState | null,
  optionsLocked: boolean,
): PollPayload | null | undefined {
  if (!form) return original ? null : undefined;
  if (!original) return buildPollCreate(form);

  const next = buildPollCreate(form);
  const out: PollPayload = {};
  if (next.question !== original.question) out.question = next.question;
  const before = original.options.map((o) => o.label);
  if (
    !optionsLocked &&
    (before.length !== next.options!.length || before.some((label, i) => label !== next.options![i]))
  ) {
    out.options = next.options;
  }
  if (next.min_choices !== original.min_choices) out.min_choices = next.min_choices;
  if (next.max_choices !== original.max_choices) out.max_choices = next.max_choices;
  if (next.show_results !== original.show_results) out.show_results = next.show_results;
  if (next.show_results_before_vote !== (original.show_results && original.show_results_before_vote)) {
    out.show_results_before_vote = next.show_results_before_vote;
  }
  if (next.show_voters !== original.show_voters) out.show_voters = next.show_voters;
  if (next.allow_vote_change !== original.allow_vote_change) {
    out.allow_vote_change = next.allow_vote_change;
  }
  if (minute(next.closes_at ?? null) !== minute(original.closes_at)) out.closes_at = next.closes_at;
  return Object.keys(out).length ? out : undefined;
}

/** "Pick up to 3" / "Pick exactly 2" / … as an i18n key + values. */
export function choiceHint(
  min: number,
  max: number | null,
): { key: "single" | "exactly" | "upTo" | "atLeast" | "between"; values: Record<string, number> } {
  if (max === 1) return { key: "single", values: {} };
  if (max !== null && min === max) return { key: "exactly", values: { count: max } };
  if (max === null) return min <= 1 ? { key: "atLeast", values: { count: 1 } } : { key: "atLeast", values: { count: min } };
  if (min <= 1) return { key: "upTo", values: { count: max } };
  return { key: "between", values: { min, max } };
}

/**
 * Whether this user still owes the poll a vote before the post may be marked
 * as read ("Got it" in the popup, "Mark as read" / "Mark all as read" in the
 * feed): there is a poll, it is still open (not closed, its closing time not
 * past) and they haven't voted. A removed poll (`null`) owes nothing.
 */
export function pollNeedsVote(poll: AnnouncementPoll | null | undefined, now: number = Date.now()): boolean {
  if (!poll || poll.is_closed || poll.my_option_ids.length > 0) return false;
  if (poll.closes_at) {
    const closes = Date.parse(poll.closes_at);
    if (Number.isFinite(closes) && closes <= now) return false;
  }
  return true;
}
