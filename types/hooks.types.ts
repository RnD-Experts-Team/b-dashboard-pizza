export interface WbrComplaint {
  id: number;
  external_entry_number: number;
  store_label: string;
  issue: string;
  suggestion: string | null;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
  complaint_date: string;
  submitted_at: string;
  manager_informed: string | null;
  created_at: string;
  updated_at: string;
}

export interface WbrFeedback {
  id: number;
  external_entry_number: number;
  submitted_at: string;
  store_label: string;
  improvement_feedback: string | null;
  first_name: string;
  last_name: string;
  valued_respected_appreciated_rating: number | null;
  work_schedule_satisfaction_rating: number | null;
  created_at: string;
  updated_at: string;
}

export interface WbrHooksResponse {
  store: string;
  store_number: number;
  week_start: string;
  week_end: string;
  complaints: WbrComplaint[];
  feedbacks: WbrFeedback[];
}
