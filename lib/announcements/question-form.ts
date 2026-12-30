import type { AnnouncementQuestion } from "@/types/announcement.types";

/**
 * The question part of the composer and the answer box, as pure data: the
 * limits the server enforces (the same numbers, so a mistake is caught before
 * the request), the create / update payload rules and "does this person still
 * owe an answer".
 *
 * NOT the poll: `AnnouncementPoll.question` is only the poll's own text. This
 * is the ONE separate question a post can carry, required (the default) or
 * optional.
 */

/** The admin's question text. */
export const QUESTION_TEXT_MIN = 5;
export const QUESTION_TEXT_MAX = 500;
/** What a reader writes back. */
export const ANSWER_MIN = 10;
export const ANSWER_MAX = 2000;

/** The composer's draft question. `null` in the form = the post has none. */
export interface QuestionFormState {
  text: string;
  /**
   * true: the post stays in the popup until it is answered. A NEW question
   * starts optional (user-requested 2026-12-28); the server's own default, used
   * when it sends no flag, is required.
   */
  required: boolean;
}

export function emptyQuestionForm(): QuestionFormState {
  return { text: "", required: false };
}

export function questionFormFromQuestion(question: AnnouncementQuestion): QuestionFormState {
  return { text: question.text, required: question.required };
}

export type QuestionProblem = "short" | "long";

/** Mirrors the server's 5–500 rule on `question.text` (measured after trimming). */
export function questionProblem(form: QuestionFormState | null): QuestionProblem | null {
  if (!form) return null;
  const length = form.text.trim().length;
  if (length < QUESTION_TEXT_MIN) return "short";
  if (length > QUESTION_TEXT_MAX) return "long";
  return null;
}

/** A new question, as `question` on create (`required` is always sent, so the choice is explicit). */
export function buildQuestionCreate(form: QuestionFormState): { text: string; required: boolean } {
  return { text: form.text.trim(), required: form.required };
}

/**
 * What `question` should be on an update, or `undefined` = send nothing
 * (the key left out keeps the question and every answer):
 *
 *  - removed → `null` (the server deletes all the answers: the dialog asks first);
 *  - new → `{ text, required }`;
 *  - text and / or required changed → `{ text }` plus `required` when THAT changed
 *    (the server wants `text` every time; the answers are kept);
 *  - nothing changed → left out.
 */
export function buildQuestionUpdate(
  original: AnnouncementQuestion | null,
  form: QuestionFormState | null,
): { text: string; required?: boolean } | null | undefined {
  if (!form) return original ? null : undefined;
  if (!original) return buildQuestionCreate(form);
  const text = form.text.trim();
  const textChanged = text !== original.text.trim();
  const requiredChanged = form.required !== original.required;
  if (!textChanged && !requiredChanged) return undefined;
  return requiredChanged ? { text, required: form.required } : { text };
}

/* ────────────────────────────────────────────────────────────────────────── */
/*  The reader's answer                                                       */
/* ────────────────────────────────────────────────────────────────────────── */

/** What the server counts: the answer without the spaces around it. */
export function answerLength(answer: string): number {
  return answer.trim().length;
}

export type AnswerProblem = "short" | "long";

export function answerProblem(answer: string): AnswerProblem | null {
  const length = answerLength(answer);
  if (length < ANSWER_MIN) return "short";
  if (length > ANSWER_MAX) return "long";
  return null;
}

/** How many more characters are needed before "Send answer" turns on (0 = enough). */
export function answerCharsMissing(answer: string): number {
  return Math.max(0, ANSWER_MIN - answerLength(answer));
}

/**
 * The person still owes this post an answer: it has a REQUIRED question and
 * they have none on it. This is what keeps a post in the popup after it was
 * marked seen and what blocks "Got it" and "Mark as read". An optional
 * question never holds anything back.
 *
 * `exempt` = the person may write announcements (`WRITE_ANNOUNCEMENTS_ROUTE`,
 * decided by pizzasys): they can answer like anyone, but they never OWE an
 * answer, so nothing is held back for them (2026-12-30, like the poll vote).
 */
export function questionNeedsAnswer(
  post: { question?: AnnouncementQuestion | null },
  { exempt = false }: { exempt?: boolean } = {},
): boolean {
  if (exempt) return false;
  const question = post.question;
  return !!question && question.required && !question.my_answer;
}
