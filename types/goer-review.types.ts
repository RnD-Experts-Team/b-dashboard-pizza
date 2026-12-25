/** GOER / Top Ops reviews, from the Data service (GoerReviewInsights). */

export interface GoerReviewHead {
  report_number: number;
  review_date: string;
  /** The official score: 0 when any answer is an auto fail. */
  score: number;
  rating: string;
  /** The share of points earned, before the auto-fail rule. */
  points_score: number;
  /** Answers that failed the review by themselves. */
  auto_fails: number;
}

/** A past review, with its change since the one before it on the same form. */
export interface GoerPastReview extends GoerReviewHead {
  change: number | null;
  form_name: string;
  auditor: string;
}

export interface GoerQuestion {
  section: string;
  category: string | null;
  question: string;
  answer: string;
  points: number;
  total_points: number;
  is_auto_fail: boolean;
  /** Null when the question was not scored in the previous review. */
  previous_answer: string | null;
  previous_points: number | null;
  previous_total_points: number | null;
  was_auto_fail: boolean;
  /** Reviews in a row, up to this one, in which it lost points (0 = fine now). */
  failed_in_a_row: number;
  comments: Array<{ kind: "finding" | "note"; comment: string }>;
}

export interface GoerCategory {
  name: string;
  score: number | null;
  previous_score: number | null;
  change: number | null;
  points: number;
  total_points: number;
  points_lost: number;
  /** Questions that lost points. */
  failing: number;
  auto_fails: number;
}

/** One review of a store, compared with the one before it on the same form. */
export interface GoerReviewInsights {
  review: GoerReviewHead & {
    days_ago: number;
    form_name: string;
    auditor: string;
    points: number;
    total_points: number;
    notes: string | null;
  };
  previous: GoerReviewHead | null;
  /** The ones losing the most points first. */
  categories: GoerCategory[];
  went_down: GoerQuestion[];
  went_up: GoerQuestion[];
  /** Failing as badly as last time. */
  still_failing: GoerQuestion[];
  /** Failing now, not scored last time. */
  not_compared: GoerQuestion[];
  /** Every review of the store, newest first, whatever the date asked for. */
  history: Array<GoerPastReview & { categories: Array<Pick<GoerCategory, "name" | "score">> }>;
}

export type GoerStoreRow =
  /** Not reviewed in the range; the date is of its latest review at any time. */
  | { store: string; review: null; last_review_date: string | null }
  | {
      store: string;
      review: GoerReviewHead;
      last_review_date: string;
      previous: GoerReviewHead | null;
      went_down: number;
      went_up: number;
      still_failing: number;
      /** The questions that auto-failed the review. */
      auto_fails: string[];
      focus: Array<Pick<GoerCategory, "name" | "score" | "change">>;
    };

export interface GoerCategorySummary {
  name: string;
  score: number | null;
  change: number | null;
  points_lost: number;
  auto_fails: number;
  stores_down: number;
  stores_up: number;
}

export interface GoerQuestionSummary {
  section: string;
  category: string | null;
  question: string;
  /** Stores where it was scored, and how many of them lost points on it. */
  stores: number;
  failing: number;
  auto_fails: number;
  went_down: number;
  went_up: number;
  still_failing: number;
}

/** Business Reports: each store's latest review in the range, and what they have in common. */
export interface GoerReviewsSection {
  summary: {
    reviews: number;
    stores_reviewed: number;
    average_score: number | null;
    average_points_score: number | null;
    auto_failed: number;
  };
  stores: GoerStoreRow[];
  /** The form that `categories` and `questions` are about, and the stores reviewed on it. */
  form: string | null;
  form_stores: number;
  categories: GoerCategorySummary[];
  questions: GoerQuestionSummary[];
  /** Every review of the stores, whatever the range. */
  history: Array<GoerPastReview & { store: string }>;
}
