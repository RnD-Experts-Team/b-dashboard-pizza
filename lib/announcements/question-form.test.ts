import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ANSWER_MAX,
  ANSWER_MIN,
  QUESTION_TEXT_MAX,
  QUESTION_TEXT_MIN,
  answerCharsMissing,
  answerLength,
  answerProblem,
  buildQuestionCreate,
  buildQuestionUpdate,
  emptyQuestionForm,
  questionFormFromQuestion,
  questionNeedsAnswer,
  questionProblem,
} from "./question-form";
import { normalizeAnnouncement, normalizeQuestion, normalizeReport } from "./normalize";

const question = (
  over: Partial<{ text: string; required: boolean; my_answer: string | null }> = {},
) => ({
  id: 3,
  text: "What did you learn?",
  required: true,
  my_answer: null,
  answered_at: null,
  ...over,
});

describe("questionProblem (the admin's text, 5–500 after trimming)", () => {
  it("has no problem without a question", () => {
    assert.equal(questionProblem(null), null);
  });

  it("is short under 5 characters, spaces not counted", () => {
    assert.equal(questionProblem({ text: "", required: true }), "short");
    assert.equal(questionProblem({ text: "  abcd  ", required: true }), "short");
    assert.equal(questionProblem({ text: "abcde", required: true }), null);
    assert.equal(QUESTION_TEXT_MIN, 5);
  });

  it("is long over 500", () => {
    assert.equal(questionProblem({ text: "a".repeat(QUESTION_TEXT_MAX), required: true }), null);
    assert.equal(questionProblem({ text: "a".repeat(QUESTION_TEXT_MAX + 1), required: false }), "long");
  });
});

describe("buildQuestionCreate / buildQuestionUpdate", () => {
  it("the empty form starts optional (the Required box is off until the admin ticks it)", () => {
    assert.deepEqual(emptyQuestionForm(), { text: "", required: false });
  });

  it("the form is filled from the post's question, Required box included", () => {
    assert.deepEqual(questionFormFromQuestion(question({ required: false })), {
      text: "What did you learn?",
      required: false,
    });
  });

  it("create sends the trimmed text and always says whether it is required", () => {
    assert.deepEqual(buildQuestionCreate({ text: "  Why?? yes  ", required: true }), {
      text: "Why?? yes",
      required: true,
    });
    assert.deepEqual(buildQuestionCreate({ text: "Why?? yes", required: false }), {
      text: "Why?? yes",
      required: false,
    });
  });

  it("update: nothing on both sides sends nothing", () => {
    assert.equal(buildQuestionUpdate(null, null), undefined);
  });

  it("update: a new question is sent", () => {
    assert.deepEqual(buildQuestionUpdate(null, { text: "A new one?", required: false }), {
      text: "A new one?",
      required: false,
    });
  });

  it("update: unchanged text (even with spaces around it) leaves the key out", () => {
    assert.equal(buildQuestionUpdate(question(), { text: "What did you learn?", required: true }), undefined);
    assert.equal(
      buildQuestionUpdate(question(), { text: "  What did you learn?  ", required: true }),
      undefined,
    );
  });

  it("update: changed text sends only the text (answers are kept by the server)", () => {
    assert.deepEqual(
      buildQuestionUpdate(question(), { text: "What did you learn today?", required: true }),
      { text: "What did you learn today?" },
    );
  });

  it("update: only Required changed still sends the text, plus required", () => {
    assert.deepEqual(
      buildQuestionUpdate(question(), { text: "What did you learn?", required: false }),
      { text: "What did you learn?", required: false },
    );
    assert.deepEqual(
      buildQuestionUpdate(question({ required: false }), { text: "What did you learn?", required: true }),
      { text: "What did you learn?", required: true },
    );
  });

  it("update: text and Required both changed sends both", () => {
    assert.deepEqual(
      buildQuestionUpdate(question(), { text: "A different one?", required: false }),
      { text: "A different one?", required: false },
    );
  });

  it("update: removing sends null", () => {
    assert.equal(buildQuestionUpdate(question(), null), null);
  });
});

describe("the reader's answer (10–2000 after trimming)", () => {
  it("counts without the spaces around it", () => {
    assert.equal(answerLength("  hello  "), 5);
    assert.equal(answerCharsMissing("  hello  "), ANSWER_MIN - 5);
    assert.equal(answerCharsMissing("a".repeat(ANSWER_MIN)), 0);
    assert.equal(answerCharsMissing(""), ANSWER_MIN);
  });

  it("is short under 10, ok up to 2000, long over", () => {
    assert.equal(answerProblem("123456789"), "short");
    assert.equal(answerProblem("1234567890"), null);
    assert.equal(answerProblem(`         x${" ".repeat(20)}`), "short");
    assert.equal(answerProblem("a".repeat(ANSWER_MAX)), null);
    assert.equal(answerProblem("a".repeat(ANSWER_MAX + 1)), "long");
  });
});

describe("questionNeedsAnswer", () => {
  it("is false without a question", () => {
    assert.equal(questionNeedsAnswer({ question: null }), false);
    assert.equal(questionNeedsAnswer({}), false);
  });

  it("is true while a REQUIRED question has no answer", () => {
    assert.equal(questionNeedsAnswer({ question: question() }), true);
  });

  it("is never true for an optional question, answered or not", () => {
    assert.equal(questionNeedsAnswer({ question: question({ required: false }) }), false);
    assert.equal(
      questionNeedsAnswer({ question: question({ required: false, my_answer: "An answer anyway." }) }),
      false,
    );
  });

  it("is false once answered", () => {
    assert.equal(questionNeedsAnswer({ question: question({ my_answer: "I learned a lot today." }) }), false);
  });

  it("is never true for someone who may write announcements (exempt), answered or not", () => {
    assert.equal(questionNeedsAnswer({ question: question() }, { exempt: true }), false);
    assert.equal(questionNeedsAnswer({ question: question({ my_answer: "Answered anyway." }) }, { exempt: true }), false);
  });

  it("exempt false (or left out) changes nothing for everyone else", () => {
    assert.equal(questionNeedsAnswer({ question: question() }, { exempt: false }), true);
    assert.equal(questionNeedsAnswer({ question: question() }, {}), true);
  });
});

describe("normalizeQuestion", () => {
  it("reads an unanswered question", () => {
    assert.deepEqual(
      normalizeQuestion({ id: 1, text: "Why?", required: true, my_answer: null, answered_at: null }),
      { id: 1, text: "Why?", required: true, my_answer: null, answered_at: null },
    );
  });

  it("reads required: false, and takes a missing flag as required (the server default)", () => {
    assert.equal(normalizeQuestion({ id: 1, text: "Why?", required: false })?.required, false);
    assert.equal(normalizeQuestion({ id: 1, text: "Why?" })?.required, true);
    assert.equal(normalizeQuestion({ id: 1, text: "Why?", required: null })?.required, true);
  });

  it("reads an answered one, with the admin count when it is there", () => {
    assert.deepEqual(
      normalizeQuestion({ id: "2", text: "Why?", my_answer: "Because.", answered_at: "2026-12-28T10:00:00Z", answers_count: 4 }),
      {
        id: 2,
        text: "Why?",
        required: true,
        my_answer: "Because.",
        answered_at: "2026-12-28T10:00:00Z",
        answers_count: 4,
      },
    );
  });

  it("reads the bare answer of the PUT, wrapped or not", () => {
    const bare = { id: 1, text: "Why?", my_answer: "Because.", answered_at: "2026-12-28T10:00:00Z" };
    assert.equal(normalizeQuestion(bare)?.my_answer, "Because.");
    assert.equal(normalizeQuestion({ data: bare })?.my_answer, "Because.");
  });

  it("leaves the count absent when the endpoint did not send it", () => {
    assert.equal("answers_count" in (normalizeQuestion({ id: 1, text: "Why?" }) ?? {}), false);
  });

  it("is null for no question or one it can't read", () => {
    assert.equal(normalizeQuestion(null), null);
    assert.equal(normalizeQuestion(undefined), null);
    assert.equal(normalizeQuestion({ text: "no id" }), null);
    assert.equal(normalizeQuestion({ id: 1 }), null);
  });

  it("treats a blank answer as no answer", () => {
    const q = normalizeQuestion({ id: 1, text: "Why?", my_answer: "   ", answered_at: "2026-12-28T10:00:00Z" });
    assert.equal(q?.my_answer, null);
    assert.equal(q?.answered_at, null);
  });
});

describe("a post carries its question", () => {
  it("normalizeAnnouncement reads it and defaults to null", () => {
    const post = normalizeAnnouncement({ id: 9, title: "t", body: "b", question: { id: 1, text: "Why?", my_answer: null } });
    assert.equal(post.question?.text, "Why?");
    assert.equal(normalizeAnnouncement({ id: 9, title: "t", body: "b" }).question, null);
  });
});

describe("the report's question block", () => {
  it("is null on a post without a question and read when there is one", () => {
    assert.equal(normalizeReport({ announcement: { id: 1 }, summary: {} }).question, null);
    const report = normalizeReport({
      announcement: { id: 1 },
      summary: { question_answers: 12 },
      question: {
        id: 4,
        text: "Why?",
        required: false,
        audience_count: 40,
        answers_count: 12,
        not_answered_count: 28,
        answer_rate: 30,
        answers: {
          data: [{ id: 5, name: "Sam", email: "s@x.co", answer: "Because of things.", answered_at: "2026-12-28T10:00:00Z" }],
          meta: { current_page: 1, per_page: 20, total: 12, last_page: 1 },
        },
        not_answered: { data: [{ id: 6, name: "Lee", email: null }], meta: { current_page: 1, per_page: 20, total: 28, last_page: 2 } },
      },
    });
    assert.equal(report.summary.question_answers, 12);
    assert.equal(report.question?.answer_rate, 30);
    assert.equal(report.question?.required, false);
    assert.equal(report.question?.answers.data[0].answer, "Because of things.");
    assert.equal(report.question?.not_answered.meta.last_page, 2);
  });
});
