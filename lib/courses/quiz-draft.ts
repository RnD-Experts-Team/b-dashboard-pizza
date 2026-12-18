import type {
  BuilderLesson,
  QuestionType,
  QuizLessonPayload,
  QuizQuestionPayload,
  UpdateLessonPayload,
} from "@/types/courses.types";

/**
 * The quiz editor's working copy and its checks (guide §5.5). Pure, no React.
 *
 * The server is the referee (`QUIZ_INVALID`), but it answers one problem at a
 * time; these checks give the author every problem at once, in plain words,
 * before anything is sent. They mirror the rules, never extend them:
 *   • 1–100 questions, each 2–10 options
 *   • `single` = exactly one right option, `multiple` = at least one
 *   • question text ≤ 2000, option text ≤ 1000, points 1–100
 *   • pass mark 1–100, attempts 1–10
 *
 * Numbers are kept as strings while typing (an empty box is not a 0).
 */

export const QUIZ_LIMITS = {
  titleMax: 200,
  questionsMin: 1,
  questionsMax: 100,
  optionsMin: 2,
  optionsMax: 10,
  questionTextMax: 2000,
  optionTextMax: 1000,
  pointsMin: 1,
  pointsMax: 100,
  passMin: 1,
  passMax: 100,
  attemptsMin: 1,
  attemptsMax: 10,
} as const;

export const DEFAULT_PASS_PERCENT = 80;
export const DEFAULT_MAX_ATTEMPTS = 3;

export interface OptionDraft {
  key: string;
  text: string;
  isCorrect: boolean;
}

export interface QuestionDraft {
  key: string;
  type: QuestionType;
  text: string;
  points: string;
  options: OptionDraft[];
}

export interface QuizDraft {
  title: string;
  isRequired: boolean;
  passPercent: string;
  maxAttempts: string;
  questions: QuestionDraft[];
}

/* ── Keys & blank pieces ────────────────────────────────────────────────────── */

let counter = 0;
const nextKey = (prefix: string) => `${prefix}${++counter}`;

export function blankOption(isCorrect = false): OptionDraft {
  return { key: nextKey("o"), text: "", isCorrect };
}

export function blankQuestion(type: QuestionType = "single"): QuestionDraft {
  return {
    key: nextKey("q"),
    type,
    text: "",
    points: "1",
    options: [blankOption(true), blankOption(false)],
  };
}

export function blankQuizDraft(): QuizDraft {
  return {
    title: "",
    isRequired: true,
    passPercent: String(DEFAULT_PASS_PERCENT),
    maxAttempts: String(DEFAULT_MAX_ATTEMPTS),
    questions: [blankQuestion()],
  };
}

/** The editor's copy of a saved quiz lesson. */
export function draftFromLesson(lesson: BuilderLesson): QuizDraft {
  const quiz = lesson.quiz;
  return {
    title: lesson.title,
    isRequired: lesson.is_required,
    passPercent: String(quiz?.pass_percent ?? DEFAULT_PASS_PERCENT),
    maxAttempts: String(quiz?.max_attempts ?? DEFAULT_MAX_ATTEMPTS),
    questions: [...(quiz?.questions ?? [])]
      .sort((a, b) => a.position - b.position)
      .map((q) => ({
        key: nextKey("q"),
        type: q.type,
        text: q.text,
        points: String(q.points),
        options: [...q.options]
          .sort((a, b) => a.position - b.position)
          .map((o) => ({ key: nextKey("o"), text: o.text, isCorrect: o.is_correct })),
      })),
  };
}

/* ── Edits (all return new objects) ─────────────────────────────────────────── */

/** Switching to "single" keeps only the first right answer. */
export function withQuestionType(question: QuestionDraft, type: QuestionType): QuestionDraft {
  if (type === question.type) return question;
  let seen = false;
  const options =
    type === "single"
      ? question.options.map((o) => {
          if (!o.isCorrect) return o;
          if (seen) return { ...o, isCorrect: false };
          seen = true;
          return o;
        })
      : question.options;
  return { ...question, type, options };
}

/** "single": this option becomes the only right one. "multiple": it flips. */
export function withCorrectToggled(question: QuestionDraft, optionKey: string): QuestionDraft {
  return {
    ...question,
    options: question.options.map((o) => {
      if (question.type === "single") return { ...o, isCorrect: o.key === optionKey };
      return o.key === optionKey ? { ...o, isCorrect: !o.isCorrect } : o;
    }),
  };
}

export function duplicateQuestion(question: QuestionDraft): QuestionDraft {
  return {
    ...question,
    key: nextKey("q"),
    options: question.options.map((o) => ({ ...o, key: nextKey("o") })),
  };
}

/* ── Checks ─────────────────────────────────────────────────────────────────── */

export interface QuestionErrors {
  text?: "required" | "tooLong";
  points?: "invalid";
  options?: "tooFew" | "tooMany";
  correct?: "none" | "many";
  /** By option key. */
  optionText: Record<string, "required" | "tooLong">;
}

export interface QuizErrors {
  title?: "required" | "tooLong";
  passPercent?: "invalid";
  maxAttempts?: "invalid";
  questions?: "none" | "tooMany";
  byQuestion: Record<string, QuestionErrors>;
}

/** DOM ids the editor puts on each field, so "jump to the first problem" can find it. */
export const quizFieldId = {
  title: "quiz-title",
  pass: "quiz-pass",
  attempts: "quiz-attempts",
  question: (qKey: string) => `quiz-${qKey}`,
  questionText: (qKey: string) => `quiz-${qKey}-text`,
  points: (qKey: string) => `quiz-${qKey}-points`,
  option: (qKey: string, oKey: string) => `quiz-${qKey}-${oKey}`,
};

function parseInteger(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d{1,6}$/.test(trimmed)) return null;
  return Number(trimmed);
}

function inRange(raw: string, min: number, max: number): boolean {
  const n = parseInteger(raw);
  return n !== null && n >= min && n <= max;
}

export interface QuizValidation {
  errors: QuizErrors;
  valid: boolean;
  /** The DOM id of the first problem, top to bottom. */
  firstTarget: string | null;
  /** How many problems there are (for "3 things to fix"). */
  count: number;
}

/** `questionsLocked`: someone has attempted the quiz, so the questions are not being changed. */
export function validateQuiz(
  draft: QuizDraft,
  { questionsLocked = false }: { questionsLocked?: boolean } = {},
): QuizValidation {
  const errors: QuizErrors = { byQuestion: {} };
  let firstTarget: string | null = null;
  let count = 0;
  const flag = (target: string) => {
    count++;
    if (!firstTarget) firstTarget = target;
  };

  const title = draft.title.trim();
  if (!title) {
    errors.title = "required";
    flag(quizFieldId.title);
  } else if (title.length > QUIZ_LIMITS.titleMax) {
    errors.title = "tooLong";
    flag(quizFieldId.title);
  }
  if (!inRange(draft.passPercent, QUIZ_LIMITS.passMin, QUIZ_LIMITS.passMax)) {
    errors.passPercent = "invalid";
    flag(quizFieldId.pass);
  }
  if (!inRange(draft.maxAttempts, QUIZ_LIMITS.attemptsMin, QUIZ_LIMITS.attemptsMax)) {
    errors.maxAttempts = "invalid";
    flag(quizFieldId.attempts);
  }

  if (!questionsLocked) {
    if (draft.questions.length < QUIZ_LIMITS.questionsMin) errors.questions = "none";
    else if (draft.questions.length > QUIZ_LIMITS.questionsMax) errors.questions = "tooMany";
    if (errors.questions) count++;

    for (const q of draft.questions) {
      const e: QuestionErrors = { optionText: {} };
      const text = q.text.trim();
      if (!text) e.text = "required";
      else if (text.length > QUIZ_LIMITS.questionTextMax) e.text = "tooLong";
      if (e.text) flag(quizFieldId.questionText(q.key));

      if (!inRange(q.points, QUIZ_LIMITS.pointsMin, QUIZ_LIMITS.pointsMax)) {
        e.points = "invalid";
        flag(quizFieldId.points(q.key));
      }

      if (q.options.length < QUIZ_LIMITS.optionsMin) {
        e.options = "tooFew";
        flag(quizFieldId.question(q.key));
      } else if (q.options.length > QUIZ_LIMITS.optionsMax) {
        e.options = "tooMany";
        flag(quizFieldId.question(q.key));
      }

      for (const o of q.options) {
        const optionText = o.text.trim();
        if (!optionText) e.optionText[o.key] = "required";
        else if (optionText.length > QUIZ_LIMITS.optionTextMax) e.optionText[o.key] = "tooLong";
        if (e.optionText[o.key]) flag(quizFieldId.option(q.key, o.key));
      }

      const right = q.options.filter((o) => o.isCorrect).length;
      if (right === 0) {
        e.correct = "none";
        flag(quizFieldId.question(q.key));
      } else if (q.type === "single" && right > 1) {
        e.correct = "many";
        flag(quizFieldId.question(q.key));
      }

      if (e.text || e.points || e.options || e.correct || Object.keys(e.optionText).length > 0) {
        errors.byQuestion[q.key] = e;
      }
    }
  }

  return { errors, valid: count === 0, firstTarget, count };
}

/** Everything the author typed, without the editor's own keys: equal signatures = no unsaved changes. */
export function draftSignature(draft: QuizDraft): string {
  return JSON.stringify([
    draft.title,
    draft.isRequired,
    draft.passPercent,
    draft.maxAttempts,
    draft.questions.map((q) => [q.type, q.text, q.points, q.options.map((o) => [o.text, o.isCorrect])]),
  ]);
}

/* ── Totals ─────────────────────────────────────────────────────────────────── */

/** Sum of the valid point values (an empty or wrong box counts as 0). */
export function totalPoints(draft: QuizDraft): number {
  return draft.questions.reduce((sum, q) => {
    const n = parseInteger(q.points);
    return sum + (n !== null && n >= QUIZ_LIMITS.pointsMin && n <= QUIZ_LIMITS.pointsMax ? n : 0);
  }, 0);
}

/* ── Payloads ───────────────────────────────────────────────────────────────── */

export function toQuestionPayloads(draft: QuizDraft): QuizQuestionPayload[] {
  return draft.questions.map((q) => ({
    type: q.type,
    text: q.text.trim(),
    points: parseInteger(q.points) ?? 1,
    options: q.options.map((o) => ({ text: o.text.trim(), is_correct: o.isCorrect })),
  }));
}

/** A new quiz lesson. Call only after `validateQuiz` passed. */
export function addQuizPayload(draft: QuizDraft): QuizLessonPayload {
  return {
    type: "quiz",
    title: draft.title.trim(),
    is_required: draft.isRequired,
    pass_percent: parseInteger(draft.passPercent) ?? DEFAULT_PASS_PERCENT,
    max_attempts: parseInteger(draft.maxAttempts) ?? DEFAULT_MAX_ATTEMPTS,
    questions: toQuestionPayloads(draft),
  };
}

/**
 * Only what changed against the saved lesson. `questions` replaces the WHOLE
 * list on the server, so it is sent only when the questions really differ, and
 * never when they are locked (`QUIZ_LOCKED`).
 */
export function updateQuizPayload(
  lesson: BuilderLesson,
  draft: QuizDraft,
  { questionsLocked = false }: { questionsLocked?: boolean } = {},
): UpdateLessonPayload {
  const saved = draftFromLesson(lesson);
  const payload: UpdateLessonPayload = {};

  if (draft.title.trim() !== saved.title) payload.title = draft.title.trim();
  if (draft.isRequired !== saved.isRequired) payload.is_required = draft.isRequired;
  const pass = parseInteger(draft.passPercent);
  if (pass !== null && pass !== parseInteger(saved.passPercent)) payload.pass_percent = pass;
  const attempts = parseInteger(draft.maxAttempts);
  if (attempts !== null && attempts !== parseInteger(saved.maxAttempts)) payload.max_attempts = attempts;

  if (!questionsLocked) {
    const next = toQuestionPayloads(draft);
    if (JSON.stringify(next) !== JSON.stringify(toQuestionPayloads(saved))) payload.questions = next;
  }
  return payload;
}

export function isEmptyUpdate(payload: UpdateLessonPayload): boolean {
  return Object.keys(payload).length === 0;
}
