import type {
  DeliveryCategoryCode,
  DeliveryModeCode,
  EmployerBusinessKindCode,
  EmploymentTypeCode,
} from './taxonomy';

export type JobCategory = 'Delivery' | 'Pickup-Drop' | 'Warehouse' | 'Hub' | DeliveryCategoryCode;
export type JobStatus = 'draft' | 'pending' | 'approved' | 'paused' | 'closed' | 'rejected';
export type AppStatus =
  | 'applied'
  | 'viewed'
  | 'shortlisted'
  | 'interview_scheduled'
  | 'selected'
  | 'hired'
  | 'joined'
  | 'rejected'
  | 'withdrawn';

export interface ScreeningQuestion {
  id: string;
  question: string;
  required?: boolean;
}

export interface ScreeningAnswer {
  question: string;
  answer: string;
}

export interface Job {
  id: string;
  employer_id: string;
  title: string;
  company: string;
  city: string;
  area: string;
  state_name?: string | null;
  pincode?: string | null;
  category: JobCategory;
  delivery_category?: DeliveryCategoryCode;
  employment_type?: EmploymentTypeCode;
  delivery_mode?: DeliveryModeCode;
  compensation_mode?: 'monthly' | 'daily' | 'per_order';
  min_salary: number;
  max_salary: number;
  daily_pay_inr?: number | null;
  per_order_pay_inr?: number | null;
  incentive_summary?: string | null;
  joining_bonus_inr?: number | null;
  shift: string;
  shift_start?: string | null;
  shift_end?: string | null;
  working_days?: string | null;
  weekly_off?: string | null;
  vehicle: string;
  company_vehicle_provided?: boolean;
  fuel_allowance: boolean;
  ev_charging_allowance?: boolean;
  licence_required: boolean;
  fresher_friendly?: boolean;
  immediate_joining?: boolean;
  smartphone_required?: boolean;
  experience: string;
  experience_required?: string;
  reporting_hub?: string | null;
  delivery_zone?: string | null;
  search_radius_km?: number;
  urgency?: 'normal' | 'urgent' | 'immediate';
  joining_date?: string | null;
  deductions_note?: string | null;
  interview_mode?: 'in_person' | 'phone' | 'video' | 'hub_walkin';
  interview_location?: string | null;
  screening_questions?: ScreeningQuestion[];
  description: string;
  openings: number;
  status: JobStatus;
  expires_at: string;
  created_at: string;
  moderation_note?: string;
  is_flagged?: boolean;
  flag_reason?: string | null;
  is_template?: boolean;
  template_name?: string | null;
  employer_status?: EmployerStatus | string;
}

export interface Application {
  id: string;
  job_id: string;
  candidate_id: string;
  status: AppStatus;
  created_at: string;
  history: { status: AppStatus; at: string; reason?: string }[];
  screening_answers?: ScreeningAnswer[];
  company?: string;
  job_title?: string;
  area?: string;
  city?: string;
}

export interface Interview {
  id: string;
  application_id: string;
  job_id: string;
  employer_id: string;
  worker_id: string;
  job_title?: string;
  company?: string;
  candidate_code?: string;
  scheduled_at: string;
  interview_mode: 'in_person' | 'phone' | 'video' | 'hub_walkin';
  location_or_details: string;
  interviewer_name?: string | null;
  status: 'scheduled' | 'accepted' | 'declined' | 'reschedule_requested' | 'rescheduled' | 'completed' | 'cancelled' | 'no_show';
  worker_note?: string | null;
  employer_note?: string | null;
  created_at: string;
}

export interface WorkerProfile {
  full_name?: string;
  first_name: string;
  phone?: string;
  city: string;
  state_name?: string;
  area: string;
  pincode?: string;
  experience: string;
  vehicle: string;
  own_vehicle: boolean;
  has_driving_licence?: boolean;
  available: boolean;
  discoverable: boolean;
  preferred_language?: 'en' | 'hi';
  age_confirmed?: boolean;
  preferred_categories?: string[];
  employment_preference?: string;
  shift_preference?: string;
  joining_availability?: 'immediate' | 'within_7_days' | 'within_15_days' | 'within_30_days';
  expected_earnings_inr?: number;
  expected_earnings_period?: 'monthly' | 'daily' | 'per_order';
  preferred_radius_km?: number;
  willing_nearby_areas?: boolean;
  allow_direct_discovery_invites?: boolean;
  public_profile_opt_in?: boolean;
}

export interface Candidate {
  id: string;
  code: string;
  city: string;
  area: string;
  experience: string;
  vehicle: string;
  own_vehicle: boolean;
  has_driving_licence?: boolean;
  available: boolean;
  languages: string[];
  skills: string[];
  category?: string;
  shift_preference?: string;
  joining_availability?: string;
  expected_earnings_inr?: number;
}

export type EmployerStatus = 'unverified' | 'verified' | 'info_required' | 'rejected' | 'suspended';
export interface Employer {
  id: string;
  name: string;
  display_name?: string;
  city: string;
  kind: string;
  business_kind?: EmployerBusinessKindCode;
  website?: string;
  gst_number?: string;
  verification_note?: string;
  status: EmployerStatus;
  joined: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: string;
  action: string;
  target: string;
  reason?: string;
}

export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export interface Ticket {
  id: string;
  subject: string;
  body: string;
  from: 'worker' | 'employer';
  topic: string;
  status: TicketStatus;
  created_at: string;
}

export interface Message {
  id: string;
  from: 'me' | 'them';
  text: string;
  at: string;
}
export interface Thread {
  id: string;
  participant: string;
  role: string;
  job_id: string;
  job_title?: string;
  messages: Message[];
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  at: string;
  read: boolean;
  href?: string;
  kind?: string;
}

export interface TeamMember {
  id: string;
  name: string;
  role: 'Owner' | 'Hiring Manager' | 'Recruiter' | 'Viewer';
  status: 'active' | 'invited' | 'removed';
}

export interface Prefs {
  jobAlerts: boolean;
  statusUpdates: boolean;
  language: 'en' | 'hi';
}

export interface PilotState {
  version: 1;
  jobs: Job[];
  applications: Application[];
  saved: string[];
  profile: WorkerProfile;
  candidates: Candidate[];
  employers: Employer[];
  audit: AuditEntry[];
  tickets: Ticket[];
  threads: Thread[];
  notifications: Notice[];
  team: TeamMember[];
  prefs: Prefs;
}
