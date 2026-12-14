"use client";

import { useEffect, useState } from "react";
import { coursesService } from "@/lib/api/services/courses.service";

/** The words behind a quiz's ids: what a person report cannot say by itself. */
export interface QuizText {
  questions: Record<
    string,
    { text: string; points: number; options: Record<string, string> }
  >;
}

/**
 * The person report names questions and options only by id. Someone who may
 * also BUILD the course can read the questions from the builder's `GET
 * courses/{id}`, so their report can show the words. It is best effort: a
 * reports-only user (403), or any failure, simply leaves the ids as they are.
 * Keyed by lesson id. `null` until loaded or when unavailable.
 */
export function useQuizText(courseId: number | null, enabled: boolean): Record<number, QuizText> | null {
  const [map, setMap] = useState<Record<number, QuizText> | null>(null);

  useEffect(() => {
    if (!enabled || courseId === null) {
      setMap(null);
      return;
    }
    const controller = new AbortController();
    coursesService
      .get(courseId, controller.signal)
      .then((course) => {
        const out: Record<number, QuizText> = {};
        for (const lesson of course.lessons) {
          if (!lesson.quiz) continue;
          const questions: QuizText["questions"] = {};
          for (const q of lesson.quiz.questions) {
            questions[String(q.id)] = {
              text: q.text,
              points: q.points,
              options: Object.fromEntries(q.options.map((o) => [String(o.id), o.text])),
            };
          }
          out[lesson.id] = { questions };
        }
        setMap(out);
      })
      .catch(() => {
        /* ids stay as they are */
      });
    return () => controller.abort();
  }, [courseId, enabled]);

  return map;
}
