/**
 * Courses (training) — ToolboxPizza `{TOOLBOX}/api/v1`, reached through
 * `/api/toolbox/*`. Wire types, 1:1 with docs/COURSES.md (snake_case on purpose:
 * no remapping layer, so a field named in the contract is the field used here).
 *
 * Money for nobody, dates are `YYYY-MM-DD` in UTC (`due_date`), timestamps are
 * ISO 8601 UTC.
 */

/* ── Vocabulary ─────────────────────────────────────────────────────────────── */

export type CourseStatus = "draft" | "published" | "archived";
/** `cancelled` (unassigned) only appears in a person's history. */
export type EnrollmentStatus = "not_started" | "in_progress" | "completed" | "cancelled";
/** `assigned` by HQ (has a due date), or `self`: started by the learner from the course library (none). */
export type EnrollmentSource = "assigned" | "self";
export type LessonType = "video" | "quiz";
export type QuestionType = "single" | "multiple";
export type AssignAudience = "stores" | "store_roles" | "people";
/** What a learner sees for a lesson. A `locked` lesson carries no video url and no questions. */
export type LessonState = "done" | "open" | "locked";

export interface UserRef {
  id: number;
  name: string;
}

export interface PersonRef extends UserRef {
  email: string;
}

/** Laravel paginator, as `GET courses` returns it (no `data` wrapper around it). */
export interface Paginator<T> {
  data: T[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
  from?: number | null;
  to?: number | null;
}

/* ── Courses (HQ) ───────────────────────────────────────────────────────────── */

/**
 * `overdue` overlaps the other counts: an open enrollment past its due date.
 * Every number counts ASSIGNED people only, except `self_started`.
 */
export interface CourseCounts {
  assigned: number;
  not_started: number;
  in_progress: number;
  completed: number;
  overdue: number;
  /** People who started it from the course library. */
  self_started: number;
}

/** One entry of the HQ-kept course Type list (Meeting, Training, …). */
export interface CourseType {
  id: number;
  name: string;
}

export interface Course {
  id: number;
  title: string;
  description: string | null;
  cover_url: string | null;
  /** `null` = no type. A deleted type still shows its name on the courses that used it. */
  course_type: CourseType | null;
  status: CourseStatus;
  status_label: string;
  /** Show ONLY these status buttons. */
  allowed_transitions: CourseStatus[];
  /** False for an archived course: hide every edit control. */
  is_editable: boolean;
  lessons_count: number;
  /** In the course library: anyone signed in can start it. */
  is_public: boolean;
  /** For self-started learners: lessons unlock in order (`false` = all open from the start). */
  public_in_order: boolean;
  created_by: UserRef | null;
  created_at: string;
  updated_at: string;
  /** Present on `GET courses` rows. */
  counts?: CourseCounts;
}

/** One playable version of a lesson video. Ordered low → high; `high` is always there. */
export interface VideoQuality {
  key: "low" | "medium" | "high";
  /** "360p", "480p", "720p" or "Original" (the server's own words). */
  label: string;
  stream_url: string;
}

export type TranscodeStatus = "none" | "pending" | "processing" | "downloading" | "completed" | "failed";

export interface AdminVideo {
  id: number;
  file_name: string;
  size_bytes: number;
  duration_seconds: number;
  width: number | null;
  height: number | null;
  /** Signed preview link with no seek limit. Never build one by hand. */
  stream_url: string;
  /** The playable levels (low/medium only once their file exists), low → high. */
  qualities: VideoQuality[];
  transcode_status: TranscodeStatus;
  /** Why the last transcode failed; `null` otherwise. */
  transcode_error: string | null;
}

export interface QuizOption {
  id: number;
  text: string;
  is_correct: boolean;
  position: number;
}

export interface QuizQuestion {
  id: number;
  type: QuestionType;
  text: string;
  points: number;
  position: number;
  options: QuizOption[];
}

export interface AdminQuiz {
  pass_percent: number;
  max_attempts: number;
  total_points: number;
  questions: QuizQuestion[];
}

export interface BuilderLesson {
  id: number;
  type: LessonType;
  title: string;
  position: number;
  is_required: boolean;
  video: AdminVideo | null;
  quiz: AdminQuiz | null;
  /** Video lessons: someone started watching → "Replace video" is disabled. */
  has_progress?: boolean;
  /** Quiz lessons: someone attempted it → "Edit questions" is disabled. */
  has_attempts?: boolean;
}

export interface CourseAssignment {
  id: number;
  audience: AssignAudience;
  user_ids: number[] | null;
  stores: string[] | null;
  roles: string[] | null;
  due_date: string;
  created_count: number;
  skipped_count: number;
  reactivated_count: number;
  assigned_by: UserRef | null;
  created_at: string;
}

/** What the upload code needs from `GET courses/{id}`. */
export interface UploadConfig {
  chunk_size_bytes: number;
  min_chunk_bytes: number;
  max_chunks: number;
}

export interface CourseDetail extends Course {
  lessons: BuilderLesson[];
  assignments: CourseAssignment[];
  upload: UploadConfig;
}

export interface CourseListQuery {
  status?: CourseStatus;
  search?: string;
  /** Store code such as `03795-00001`: counts only that store's people. */
  store?: string;
  /** Only courses of this type. */
  course_type_id?: number;
  /** `1` only public, `0` only private. */
  public?: 0 | 1;
  per_page?: number;
  page?: number;
}

export interface CreateCoursePayload {
  title: string;
  description?: string;
  cover?: File;
  course_type_id?: number;
  /** Server default `false`. */
  is_public?: boolean;
  /** Server default `true`. */
  public_in_order?: boolean;
}

export interface UpdateCoursePayload {
  title?: string;
  description?: string;
  cover?: File;
  /** `null` clears the type; leaving it out keeps it. */
  course_type_id?: number | null;
  /** Ignored by the server when `cover` is sent. */
  remove_cover?: boolean;
  is_public?: boolean;
  public_in_order?: boolean;
  /** Must be in `allowed_transitions`. */
  status?: Extract<CourseStatus, "published" | "archived">;
  /** EVERY lesson id of the course, in the new order. */
  lesson_order?: number[];
}

/* ── Lessons (HQ) ───────────────────────────────────────────────────────────── */

export interface QuizOptionPayload {
  text: string;
  is_correct: boolean;
}

export interface QuizQuestionPayload {
  type: QuestionType;
  text: string;
  /** 1–100, default 1. */
  points?: number;
  /** 2–10. */
  options: QuizOptionPayload[];
}

export interface VideoLessonPayload {
  type: "video";
  title: string;
  is_required?: boolean;
  upload_uuid: string;
}

export interface QuizLessonPayload {
  type: "quiz";
  title: string;
  is_required?: boolean;
  /** 1–100, default 80. */
  pass_percent?: number;
  /** 1–10, default 3. */
  max_attempts?: number;
  /** 1–100 questions. */
  questions: QuizQuestionPayload[];
}

export type AddLessonPayload = VideoLessonPayload | QuizLessonPayload;

/** Send only what changed. `questions` replaces the WHOLE list. */
export interface UpdateLessonPayload {
  title?: string;
  is_required?: boolean;
  /** Video only: replaces the video. */
  upload_uuid?: string;
  /** Quiz only. */
  pass_percent?: number;
  max_attempts?: number;
  questions?: QuizQuestionPayload[];
}

/* ── Video upload ───────────────────────────────────────────────────────────── */

export interface InitUploadPayload {
  total_chunks: number;
  total_size: number;
  /** Must end in `.mp4`. */
  file_name: string;
  /** 1–21600 (6 h). */
  duration_seconds: number;
  width?: number;
  height?: number;
}

export interface InitUploadResult {
  upload_uuid: string;
  total_chunks: number;
  chunk_size_bytes: number;
  min_chunk_bytes: number;
}

export interface ChunkResult {
  upload_uuid: string;
  chunk_index: number;
  /** `complete` only on the chunk that finishes the set (the file is joined and checked). */
  status: "pending" | "complete";
  received: number;
  total: number;
}

export interface CancelUploadResult {
  upload_uuid: string;
  status: "cancelled";
}

/* ── Assigning ──────────────────────────────────────────────────────────────── */

export interface AudienceStore {
  store_number: string;
  name: string;
  people: number;
}

export interface AudienceRole {
  name: string;
  people: number;
}

export interface AudiencePerson extends PersonRef {
  stores: string[];
}

export interface CourseAudience {
  stores: AudienceStore[];
  roles: AudienceRole[];
  /** Filled only when `search` has 2+ characters. */
  people: AudiencePerson[];
}

export interface AssignPayload {
  audience: AssignAudience;
  /** YYYY-MM-DD, today or later (UTC). */
  due_date: string;
  stores?: string[];
  roles?: string[];
  user_ids?: number[];
  /** Preview: nothing is written (200). */
  dry_run?: boolean;
  /**
   * Send the targeted announcement (type = the course's type, with an "Open course"
   * button) and the bell notification. Server default `true`; `false` sends nothing.
   */
  announce?: boolean;
}

export interface AssignResult {
  /** `null` on a dry run. */
  assignment_id: number | null;
  reaches: number;
  /** Will be assigned now. */
  new: number;
  /** Already have it (open or completed): left exactly as they are. */
  already: number;
  /** Unassigned before; comes back with the old progress. */
  reactivate: number;
  dry_run?: boolean;
}

/* ── Enrollments (HQ) ───────────────────────────────────────────────────────── */

export interface Enrollment {
  id: number;
  course_id: number;
  user: UserRef;
  store_code: string | null;
  status: EnrollmentStatus;
  source: EnrollmentSource;
  is_overdue: boolean;
  /** `null` for a self-started course. */
  due_date: string | null;
  required_total: number;
  required_done: number;
  progress_percent: number;
  quiz_score: number | null;
  started_at: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  last_activity_at: string | null;
}

export interface UpdateEnrollmentPayload {
  /** Moves the due date and re-arms the reminders. */
  due_date?: string;
  /** One more attempt at this quiz lesson. Send once per extra attempt. */
  extra_attempt_lesson_id?: number;
}

export interface DeleteEnrollmentResult {
  id: number;
  /** `deleted`: never started, removed. `cancelled`: started or finished, kept in history. */
  result: "deleted" | "cancelled";
}

/* ── Reports ────────────────────────────────────────────────────────────────── */

export type ReportStatusFilter = "not_started" | "in_progress" | "completed" | "overdue";
export type ReportSort =
  | "name"
  | "store"
  | "status"
  | "due_date"
  | "progress"
  | "quiz_score"
  | "completed_at"
  | "last_activity_at";
export type SortDirection = "asc" | "desc";

export interface ReportQuery {
  /** One kind of learner at a time; the server's default is `assigned`. `overdue` is refused for `self`. */
  source?: EnrollmentSource;
  status?: ReportStatusFilter;
  store?: string;
  search?: string;
  sort?: ReportSort;
  direction?: SortDirection;
  page?: number;
  /** 1–200. */
  per_page?: number;
}

export interface CourseRef {
  id: number;
  title: string;
  status: CourseStatus;
}

/** Follows the `store` filter only — not `status` or `search`. */
export interface ReportSummary extends Omit<CourseCounts, "overdue" | "self_started"> {
  /** `overdue`, `completed_on_time`, `on_time_percent` are `null` for `source=self` (no due date). */
  overdue: number | null;
  completion_percent: number;
  completed_on_time: number | null;
  on_time_percent: number | null;
  average_quiz_score: number | null;
}

export interface ReportPersonRow {
  enrollment_id: number;
  user: PersonRef;
  store_code: string | null;
  status: EnrollmentStatus;
  source: EnrollmentSource;
  is_overdue: boolean;
  due_date: string | null;
  progress_percent: number;
  required_done: number;
  required_total: number;
  quiz_score: number | null;
  started_at: string | null;
  completed_at: string | null;
  completed_on_time: boolean | null;
  last_activity_at: string | null;
  /** How often the person tried to jump ahead or play faster than real time. 0 is normal. */
  skip_attempts: number;
  /** Seconds the server refused. */
  ignored_seconds: number;
}

export interface CourseReport {
  course: CourseRef;
  /** Whose numbers these are. */
  source: EnrollmentSource;
  /** People per tab (follows `store` only). */
  source_counts: Record<EnrollmentSource, number>;
  summary: ReportSummary;
  people: Paginator<ReportPersonRow>;
}

export interface PersonVideoStats {
  duration_seconds: number;
  percent: number;
  watched_seconds: number;
  max_position: number;
  last_watched_at: string | null;
  skip_attempts: number;
  ignored_seconds: number;
}

export interface PersonQuizAttempt {
  attempt_no: number;
  score: number;
  passed: boolean;
  /** Question id → option ids picked. */
  answers: Record<string, number[]>;
  /** Question id → points earned. */
  points: Record<string, number>;
  submitted_at: string;
}

export interface PersonQuizStats {
  pass_percent: number;
  max_attempts: number;
  extra_attempts: number;
  attempts_used: number;
  best_score: number | null;
  passed: boolean;
  attempts: PersonQuizAttempt[];
}

export interface PersonLessonReport {
  id: number;
  type: LessonType;
  title: string;
  position: number;
  is_required: boolean;
  /** Deleted after this person worked on it: show it greyed. */
  removed: boolean;
  completed_at: string | null;
  video?: PersonVideoStats | null;
  quiz?: PersonQuizStats | null;
}

export interface PersonCourseReport {
  course: CourseRef;
  enrollment: ReportPersonRow & { cancelled_at: string | null };
  lessons: PersonLessonReport[];
}

export interface PersonHistoryCourse {
  course: CourseRef;
  enrollment_id: number;
  status: EnrollmentStatus;
  source: EnrollmentSource;
  is_overdue: boolean;
  store_code: string | null;
  due_date: string | null;
  progress_percent: number;
  quiz_score: number | null;
  completed_at: string | null;
  completed_on_time: boolean | null;
  cancelled_at: string | null;
}

export interface PersonHistory {
  user: PersonRef;
  courses: PersonHistoryCourse[];
}

/* ── Learner ────────────────────────────────────────────────────────────────── */

export interface LearnerCourseRef {
  id: number;
  title: string;
  description: string | null;
  cover_url: string | null;
  lessons_count: number;
  course_type?: CourseType | null;
  is_public?: boolean;
}

export interface LearnerEnrollment {
  id: number;
  source: EnrollmentSource;
  status: EnrollmentStatus;
  /** `null` for a self-started course: show no due date and no "overdue". */
  due_date: string | null;
  is_overdue: boolean;
  progress_percent: number;
  required_done: number;
  required_total: number;
  quiz_score: number | null;
  started_at: string | null;
  completed_at: string | null;
}

export interface LearnerCourseItem {
  course: LearnerCourseRef;
  enrollment: LearnerEnrollment;
}

export interface LearningList {
  /** ASSIGNED courses, already sorted: overdue first, then the nearest due date. */
  to_do: LearnerCourseItem[];
  /** Started from the library and not finished. */
  self_started: LearnerCourseItem[];
  completed: LearnerCourseItem[];
}

export interface LearnerVideo {
  duration_seconds: number;
  /** Signed, valid 4 h, supports Range. Send NO bearer. */
  stream_url: string;
  /** The playable levels, low → high; each link is signed like `stream_url`. */
  qualities: VideoQuality[];
  stream_expires_at: string;
  resume_at: number;
  max_position: number;
  /** Absolute seconds; `null` in free mode (seek freely, any speed). */
  seek_limit: number | null;
  percent: number;
  completed: boolean;
}

export interface LearnerQuizOption {
  id: number;
  text: string;
  /** Present only when `answers_revealed` is true. */
  is_correct?: boolean;
}

export interface LearnerQuizQuestion {
  id: number;
  type: QuestionType;
  text: string;
  points: number;
  options: LearnerQuizOption[];
}

export interface LearnerQuiz {
  pass_percent: number;
  attempts_used: number;
  attempts_left: number;
  /** For display only ("Attempt 3 of 3"). NEVER send it. */
  next_attempt_no: number;
  best_score: number | null;
  passed: boolean;
  answers_revealed: boolean;
  questions: LearnerQuizQuestion[];
}

export interface LearnerLesson {
  id: number;
  type: LessonType;
  title: string;
  position: number;
  is_required: boolean;
  state: LessonState;
  /** Set when `state` is `locked`: the lesson to finish first. */
  blocking_lesson_id: number | null;
  video: LearnerVideo | null;
  quiz: LearnerQuiz | null;
}

export interface LearnerCourse {
  course: LearnerCourseRef;
  enrollment: LearnerEnrollment;
  /** True once the whole course is completed: every lesson open, no seek/speed limits. */
  free_mode: boolean;
  /** Every lesson is open (self-started, any order). Lesson `state` already says so. */
  any_order: boolean;
  lessons: LearnerLesson[];
}

/* ── Course library (any signed-in user) ────────────────────────────────────── */

export interface CourseLibraryItem {
  course: LearnerCourseRef;
  /** `null` = not started (show Start). May be `assigned` if it was also assigned to them. */
  enrollment: LearnerEnrollment | null;
}

export interface CourseLibraryQuery {
  search?: string;
  course_type_id?: number;
  page?: number;
  /** 1–100. */
  per_page?: number;
}

export interface StartCourseResult {
  /** `false`: they already had it (any source). */
  created: boolean;
  enrollment: LearnerEnrollment;
}

export interface CourseProgressSummary {
  status: EnrollmentStatus;
  progress_percent: number;
  required_done: number;
  required_total: number;
}

/** `[from, to]` seconds actually played since the last report. */
export type ProgressSegment = [number, number];

export interface ProgressPayload {
  /** At most 50 pairs, seconds 0–86400. An EMPTY list on play starts the server's clock. */
  segments: ProgressSegment[];
  /** Where the player is now. */
  position: number;
}

export interface ProgressReply {
  lesson_id: number;
  percent: number;
  completed: boolean;
  completed_now: boolean;
  watched_seconds: number;
  max_position: number;
  resume_at: number;
  seek_limit: number | null;
  /** > 0: part of the report was refused. Not an error: carry on. */
  ignored_seconds: number;
  next_lesson_id: number | null;
  course: CourseProgressSummary;
}

/** Question id → option ids picked. Leave a question out (or `[]`) when skipped. */
export type QuizAnswers = Record<string, number[]>;

export interface QuizAttemptPayload {
  answers: QuizAnswers;
}

export interface QuizAttemptReply {
  lesson_id: number;
  attempt_no: number;
  score: number;
  passed: boolean;
  pass_percent: number;
  /** Question id → points earned. */
  points: Record<string, number>;
  /** True: the same answers inside 10 s — the stored result, no attempt used. */
  resent: boolean;
  attempts_used: number;
  attempts_left: number;
  best_score: number | null;
  completed: boolean;
  /** Question id → right option ids. Only once passed or out of attempts, else `null`. */
  correct_options: Record<string, number[]> | null;
  next_lesson_id: number | null;
  course: CourseProgressSummary;
}

/* ── Errors ─────────────────────────────────────────────────────────────────── */

/** The backend's own `error.code` values (docs/COURSES.md §14). */
export type CourseDomainCode =
  | "COURSE_NOT_PUBLISHED"
  | "COURSE_NOT_READY"
  | "COURSE_ARCHIVED"
  | "COURSE_STATUS_TRANSITION"
  | "LESSON_ORDER_MISMATCH"
  | "LESSON_LOCKED"
  | "LESSON_HAS_PROGRESS"
  | "QUIZ_LOCKED"
  | "QUIZ_INVALID"
  | "QUIZ_NO_ATTEMPTS_LEFT"
  | "QUIZ_ALREADY_PASSED"
  | "VIDEO_UPLOAD_NOT_FOUND"
  | "VIDEO_UPLOAD_INCOMPLETE"
  | "VIDEO_UPLOAD_INVALID"
  | "VIDEO_UPLOAD_BUSY"
  | "ENROLLMENT_NOT_ACTIVE";

/** Everything else a call can end in (HTTP status classes and transport). */
export type CourseTransportCode =
  | "NOT_AUTHENTICATED"
  | "FORBIDDEN"
  /** 403 "this service accepts user tokens only": an employee token was sent. */
  | "USER_TOKEN_ONLY"
  /** 503 "Auth server unavailable" (pizzasys did not answer): retry, never sign out. */
  | "AUTH_UNAVAILABLE"
  | "NOT_FOUND"
  | "VALIDATION"
  | "PAYLOAD_TOO_LARGE"
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "NETWORK"
  | "SERVER"
  | "CONFIG_MISSING"
  | "CANCELLED"
  | "UNKNOWN";

export type CourseErrorCode = CourseDomainCode | CourseTransportCode;

/** One item of `COURSE_NOT_READY.problems`. */
export type CourseReadinessProblemKind =
  | "no_lessons"
  | "no_required_lessons"
  | "video_missing"
  | "quiz_without_questions";

export interface CourseReadinessProblem {
  problem: CourseReadinessProblemKind;
  /** Present for `video_missing` and `quiz_without_questions`. */
  lesson_id?: number;
}
