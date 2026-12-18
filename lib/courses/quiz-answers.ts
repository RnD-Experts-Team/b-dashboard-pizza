import type { CourseError } from "@/lib/courses/errors";
import type { LearnerQuizQuestion, QuestionType, QuizAnswers } from "@/types/courses.types";

/**
 * Pure helpers for taking a quiz. The server is the referee: nothing here
 * scores an answer, decides a pass or counts attempts. These only shape what
 * is sent and how a reply is worded.
 */

/** Option ids picked per question id, as the learner is building them. */
export type Selection = Record<number, number[]>;

/** Click on an option: `single` replaces the pick, `multiple` toggles it. */
export function toggleOption(type: QuestionType, current: number[] | undefined, optionId: number): number[] {
  const picked = current ?? [];
  if (type === "single") return picked.length === 1 && picked[0] === optionId ? picked : [optionId];
  return picked.includes(optionId) ? picked.filter((id) => id !== optionId) : [...picked, optionId];
}

/**
 * The request body: question id → option ids. A question with nothing picked is
 * left out (the server counts it as skipped). Never carries an attempt number.
 */
export function buildAnswers(selection: Selection, questions: LearnerQuizQuestion[]): QuizAnswers {
  const out: QuizAnswers = {};
  for (const q of questions) {
    const picked = selection[q.id];
    if (picked && picked.length > 0) {
      // Only ids that belong to this question, in the order the options are shown.
      const valid = q.options.filter((o) => picked.includes(o.id)).map((o) => o.id);
      if (valid.length > 0) out[String(q.id)] = valid;
    }
  }
  return out;
}

export function answeredCount(selection: Selection, questions: LearnerQuizQuestion[]): number {
  return questions.filter((q) => (selection[q.id]?.length ?? 0) > 0).length;
}

export type QuestionVerdict = "right" | "partial" | "wrong";

/** How a question went, from the points the server gave for it. */
export function verdictOf(earned: number | undefined, max: number): QuestionVerdict {
  const got = earned ?? 0;
  if (got >= max && max > 0) return "right";
  if (got > 0) return "partial";
  return "wrong";
}

/** Points are whole numbers for `single`, can be fractions for `multiple`. */
export function formatPoints(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

/**
 * A failure that says nothing about the answers themselves: the request may or
 * may not have arrived, so the same answers are sent again at once. Inside 10 s
 * the server treats that as a resend (no attempt used); later it is a new try.
 */
export function isResendable(error: CourseError): boolean {
  return error.code === "NETWORK" || error.code === "TIMEOUT" || error.code === "SERVER";
}
