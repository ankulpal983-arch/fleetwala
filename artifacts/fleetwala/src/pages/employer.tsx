import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertCircle, Bell, Bookmark, BookmarkCheck, Briefcase, Building2, CalendarClock,
  CheckCheck, Copy, CreditCard, Kanban, ListChecks, Loader2, Lock, Mail, MessageSquare,
  Pause, Pencil, PhoneOff, Play, Plus, Search, Send, ShieldCheck, StickyNote,
  Trash2, UserPlus, Users, UsersRound, XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { EmptyState, Monogram, PageHeader, Stat, StatusPill } from '@/components/common';
import { EXPERIENCE, SHIFTS, VEHICLES } from '@/lib/fixtures';

const LOCAL_WORKSPACE_ID = 'employer-workspace';
import { ALL_CITIES, getLocalitiesForCity, getStateForCity, locationMatchesQuery } from '@/lib/locations';
import {
  DELIVERY_CATEGORIES, DELIVERY_MODES, EMPLOYER_BUSINESS_KINDS, EMPLOYMENT_TYPES,
  deliveryCategoryLabel, detectSuspiciousListingClaims, isDeliveryJobAllowed,
  mapDeliveryCodeToLegacy, mapLegacyCategoryToV2, type DeliveryCategoryCode,
} from '@/lib/taxonomy';
import { evaluateJobMatch } from '@/lib/matching';
import { usePilot, type JobInput } from '@/lib/store';
import { ago, istDate, istStamp, salaryRange } from '@/lib/format';
import { cn } from '@/lib/utils';
import type {
  AppStatus, Candidate, EmployerStatus, Interview, Job, JobCategory,
  JobStatus, Notice, ScreeningQuestion, TeamMember, Thread, WorkerProfile,
} from '@/lib/types';
import { getSupabase, liveMode, useSession } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import { resolveAccountIdentity } from '@/lib/identity';
import { useI18n } from '@/lib/i18n';
import {
  createLiveApplicationInvitation, createLiveCandidateInvitation, createLiveJobDraft,
  discoverLiveCandidates, getLiveConversations, getLiveEmployerApplicants,
  getLiveEmployerInterviews, getLiveEmployerJobs, getLiveEmployerOrg,
  getLiveNotifications, isVerifiedMobileRequiredError, markAllLiveNotificationsRead, markLiveNotificationRead,
  scheduleLiveInterview, sendLiveMessage, setLiveApplicationStatus, submitLiveJobDraft,
  updateLiveEmployerJobState, updateLiveInterviewOutcome, updateLiveJobDraft,
  type LiveApplicant,
} from '@/lib/repo';

function useEmployer() {
  const p = usePilot();
  const { session } = useSession();
  const { roleStatus } = useAuth();
  const [liveOrg, setLiveOrg] = useState<{ id: string; legal_name: string; employer_type: string; verification_state: string; role?: string } | null>(null);
  const [liveJobs, setLiveJobs] = useState<Job[] | null>(null);
  const [liveApplicants, setLiveApplicants] = useState<LiveApplicant[] | null>(null);
  const [liveInterviews, setLiveInterviews] = useState<Interview[] | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshLive = () => {
    if (liveMode && session) {
      setLoading(true);
      getLiveEmployerOrg()
        .then((org) => {
          setLiveOrg(org);
          if (org) {
            Promise.all([
              getLiveEmployerJobs(org.id),
              getLiveEmployerApplicants(org.id),
              getLiveEmployerInterviews(org.id),
            ])
              .then(([j, a, iv]) => {
                setLiveJobs(j ?? []);
                setLiveApplicants(a ?? []);
                setLiveInterviews(iv ?? []);
                setLoading(false);
              })
              .catch(() => setLoading(false));
          } else {
            setLiveJobs([]);
            setLiveApplicants([]);
            setLiveInterviews([]);
            setLoading(false);
          }
        })
        .catch(() => setLoading(false));
    } else {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshLive();
  }, [session?.user?.id]);

  if (liveMode) {
    const orgName = liveOrg?.legal_name || roleStatus?.employerOrg?.legal_name || 'My Organization';
    const rawState = liveOrg?.verification_state;
    const orgStatus: EmployerStatus =
      rawState === 'verified'
        ? 'verified'
        : rawState === 'suspended'
          ? 'suspended'
          : rawState === 'info_required'
            ? 'info_required'
            : rawState === 'rejected'
              ? 'rejected'
              : 'unverified';
    return {
      ...p,
      jobs: liveJobs ?? [],
      apps: liveApplicants ?? [],
      interviews: liveInterviews ?? [],
      employer: liveOrg
        ? { id: liveOrg.id, name: orgName, city: 'India', kind: liveOrg.employer_type, status: orgStatus, joined: '' }
        : undefined,
      liveOrg,
      orgName,
      isLive: true,
      loading,
      refreshLive,
    };
  }

  const jobs = p.state.jobs.filter((j) => j.employer_id === LOCAL_WORKSPACE_ID);
  const jobIds = new Set(jobs.map((j) => j.id));
  const apps = p.state.applications.filter((a) => jobIds.has(a.job_id));
  const employer = p.state.employers.find((e) => e.id === LOCAL_WORKSPACE_ID);
  return {
    ...p,
    jobs,
    apps,
    interviews: [] as Interview[],
    employer,
    liveOrg: null,
    orgName: roleStatus?.employerOrg?.legal_name || 'My Organization',
    isLive: false,
    loading: false,
    refreshLive: () => {},
  };
}

function OrgRequiredBanner() {
  return (
    <div className="mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive" role="alert">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold text-sm">Employer profile required</p>
          <p className="mt-0.5 text-muted-foreground">Complete your employer workspace setup to create delivery jobs and manage applicants.</p>
        </div>
      </div>
      <Link href="/onboarding/employer" className="inline-flex h-8 items-center rounded-md bg-destructive px-3 font-medium text-destructive-foreground" data-testid="link-complete-employer-onboarding">
        Complete Setup
      </Link>
    </div>
  );
}

function RecruiterMobileRequiredBanner({ returnPath }: { returnPath: string }) {
  return (
    <div className="mb-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs" role="alert" data-testid="banner-employer-verify-mobile">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="h-4 w-4 shrink-0 text-amber-800 mt-0.5" />
        <div>
          <p className="font-semibold text-sm text-foreground">Recruiter mobile verification required</p>
          <p className="mt-0.5 text-muted-foreground">
            Verify a +91 Indian mobile number via SMS OTP before submitting jobs, scheduling interviews, or inviting candidates. Existing jobs and applicant history remain accessible.
          </p>
        </div>
      </div>
      <Link
        href={`/verify-mobile?next=${encodeURIComponent(returnPath)}`}
        className="inline-flex h-8 shrink-0 items-center rounded-md bg-primary px-3 font-semibold text-primary-foreground hover:bg-primary/90"
        data-testid="link-employer-verify-mobile"
      >
        Verify Mobile Number
      </Link>
    </div>
  );
}

export function EmployerOverview() {
  const { jobs, apps, interviews, employer, liveOrg, orgName, isLive, loading } = useEmployer();
  const { user, roleStatus } = useAuth();
  const { lang } = useI18n();
  const identity = resolveAccountIdentity({ user, roleStatus, lang });
  const [dateRange, setDateRange] = useState<'today' | '7d' | '30d' | 'all'>('30d');
  const recruiterMobileMissing = isLive && Boolean(user) && !roleStatus.isAdmin && !roleStatus.phoneVerified;

  const filteredApps = useMemo(() => {
    if (dateRange === 'all') return apps;
    const days = dateRange === 'today' ? 1 : dateRange === '7d' ? 7 : 30;
    const cutoff = Date.now() - days * 86400000;
    return apps.filter((a) => new Date(a.created_at).getTime() >= cutoff);
  }, [apps, dateRange]);

  const by = (s: AppStatus) => filteredApps.filter((a) => a.status === s).length;
  const funnel: [string, number][] = [
    ['Applied', filteredApps.length],
    ['Viewed', filteredApps.filter((a) => a.status === 'viewed' || a.history.some((h) => h.status === 'viewed')).length],
    ['Shortlisted', filteredApps.filter((a) => ['shortlisted', 'interview_scheduled', 'selected', 'hired', 'joined'].includes(a.status)).length],
    ['Interview', filteredApps.filter((a) => ['interview_scheduled', 'selected', 'hired', 'joined'].includes(a.status)).length],
    ['Selected / Hired', filteredApps.filter((a) => ['selected', 'hired', 'joined'].includes(a.status)).length],
    ['Joined', by('joined')],
  ];
  const max = Math.max(1, funnel[0][1]);

  return (
    <div className="space-y-6">
      {isLive && !loading && !liveOrg && <OrgRequiredBanner />}
      {recruiterMobileMissing && <RecruiterMobileRequiredBanner returnPath="/employer" />}

      <PageHeader
        eyebrow={`${orgName} · Employer`}
        title={!identity.isFallback ? `Welcome, ${identity.displayName}` : 'Hiring overview'}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            Verification: <StatusPill status={employer?.status ?? 'unverified'} />
            <span className="text-xs text-muted-foreground">· {interviews.filter((i) => i.status === 'scheduled' || i.status === 'accepted').length} upcoming interviews</span>
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={dateRange} onValueChange={(v) => setDateRange(v as typeof dateRange)}>
              <SelectTrigger className="h-9 w-[135px] text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="today">Today</SelectItem>
                <SelectItem value="7d">Last 7 days</SelectItem>
                <SelectItem value="30d">Last 30 days</SelectItem>
                <SelectItem value="all">All time</SelectItem>
              </SelectContent>
            </Select>
            <Link href="/employer/jobs" className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground" data-testid="link-post-job">
              <Plus className="h-4 w-4" /> Post Delivery Job
            </Link>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Live jobs" value={jobs.filter((j) => j.status === 'approved').length} hint={`${jobs.filter((j) => j.status === 'pending').length} in moderation`} testId="stat-live-jobs" />
        <Stat label="New applicants" value={by('applied')} hint={`Selected range (${dateRange})`} />
        <Stat label="Shortlisted & Int." value={by('shortlisted') + by('interview_scheduled')} hint="Active discussions" />
        <Stat label="Hired / Joined" value={by('hired') + by('joined')} hint={isLive ? 'Live funnel' : 'Pilot funnel'} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <section className="rounded-2xl border bg-card p-5 shadow-xs">
          <h2 className="font-bold">7-Stage Hiring Conversion Funnel</h2>
          <div className="mt-4 space-y-3">
            {funnel.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[110px_1fr_36px] items-center gap-3 text-xs sm:text-sm">
                <span className="text-muted-foreground">{k}</span>
                <div className="h-5 overflow-hidden rounded bg-muted">
                  <div className="h-full origin-left bg-primary transition-transform duration-500" style={{ transform: `scaleX(${v / max})` }} />
                </div>
                <span className="text-right font-mono font-bold">{v}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Latest Applicants</h2>
            <Link href="/employer/applicants" className="text-xs font-semibold text-primary underline">Open Pipeline →</Link>
          </div>
          <ul className="mt-3 divide-y text-sm">
            {[...filteredApps].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)).slice(0, 6).map((a) => (
              <li key={a.id} className="flex items-center justify-between py-2.5 gap-2">
                <span className="min-w-0">
                  <span className="font-mono font-semibold text-xs block">
                    {'candidate_code' in a ? (a as LiveApplicant).candidate_code : (a.candidate_id === 'me' ? 'Worker' : a.candidate_id.toUpperCase())}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {'job_title' in a ? (a as LiveApplicant).job_title : jobs.find((j) => j.id === a.job_id)?.title}
                  </span>
                </span>
                <StatusPill status={a.status} />
              </li>
            ))}
            {filteredApps.length === 0 && <li className="py-6 text-center text-xs text-muted-foreground">No applicants in this date window.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}

const JOB_TEMPLATES = [
  {
    name: '2W E-Commerce Rider',
    title: 'E-Commerce Delivery Executive (Two-Wheeler)',
    delivery_category: 'ecommerce_delivery',
    employment_type: 'full_time',
    delivery_mode: 'motorcycle',
    min_salary: '18000',
    max_salary: '25000',
    fuel_allowance: true,
    licence_required: true,
    description: 'Deliver prepaid & COD parcels cleanly across designated hub zones with timely daily route completion and digital POD.',
  },
  {
    name: 'Quick-Commerce Grocery Rider',
    title: 'Quick-Commerce Grocery Delivery Rider',
    delivery_category: 'quick_commerce',
    employment_type: 'full_time',
    delivery_mode: 'bicycle',
    min_salary: '16000',
    max_salary: '22000',
    fuel_allowance: false,
    licence_required: false,
    description: 'Pick up packed grocery orders from the neighborhood store and deliver within 3–4 km routes cleanly.',
  },
  {
    name: 'Company EV Fleet Rider',
    title: 'Company EV Delivery Rider (No Own Bike Needed)',
    delivery_category: 'ev_delivery',
    employment_type: 'full_time',
    delivery_mode: 'ev_two_wheeler',
    min_salary: '17000',
    max_salary: '24000',
    fuel_allowance: true,
    licence_required: false,
    description: 'Company provides EV two-wheeler and charging dock at the hub. Immediate weekly payout and safety gear provided.',
  },
  {
    name: 'Mini-Van / LCV Driver',
    title: 'Commercial Van / Hub Delivery Driver',
    delivery_category: 'lcv_driver',
    employment_type: 'full_time',
    delivery_mode: 'lcv',
    min_salary: '22000',
    max_salary: '30000',
    fuel_allowance: true,
    licence_required: true,
    description: 'Intra-city spoke-to-hub parcel movement using commercial LCV / Cargo Van with morning shift reporting.',
  },
];

const jobSchema = z.object({
  title: z.string().trim().min(4, 'Title is too short').max(80),
  delivery_category: z.string().min(1),
  employment_type: z.string().min(1),
  delivery_mode: z.string().min(1),
  city: z.string().min(1),
  area: z.string().min(1, 'Choose an area'),
  reporting_hub: z.string().optional(),
  compensation_mode: z.enum(['monthly', 'daily', 'per_order']),
  min_salary: z.string().regex(/^\d{3,6}$/, 'Enter amount in rupees'),
  max_salary: z.string().regex(/^\d{3,6}$/, 'Enter amount in rupees'),
  daily_pay_inr: z.string().optional(),
  per_order_pay_inr: z.string().optional(),
  incentive_summary: z.string().optional(),
  deductions_note: z.string().optional(),
  shift: z.string().min(1),
  vehicle: z.string().min(1),
  experience: z.string().min(1),
  openings: z.string().regex(/^\d{1,3}$/, 'Number of openings'),
  expires_at: z.string().min(1, 'Pick a closing date'),
  company_vehicle_provided: z.boolean(),
  fuel_allowance: z.boolean(),
  licence_required: z.boolean(),
  fresher_friendly: z.boolean(),
  interview_mode: z.enum(['in_person', 'phone', 'video', 'hub_walkin']),
  interview_location: z.string().optional(),
  screening_question_1: z.string().optional(),
  screening_question_2: z.string().optional(),
  description: z.string().trim().min(10, 'Describe the work in at least 10 characters').max(1500),
}).refine((v) => Number(v.max_salary) >= Number(v.min_salary), { path: ['max_salary'], message: 'Max pay must be >= Min pay' });

type JobForm = z.infer<typeof jobSchema>;

const toForm = (j?: Job): JobForm => ({
  title: j?.title ?? '',
  delivery_category: j?.delivery_category ?? mapLegacyCategoryToV2(j?.category),
  employment_type: j?.employment_type ?? 'full_time',
  delivery_mode: j?.delivery_mode ?? 'motorcycle',
  city: j?.city || 'Delhi NCR',
  area: j?.area || getLocalitiesForCity(j?.city || 'Delhi NCR')[0] || 'Dwarka',
  reporting_hub: j?.reporting_hub ?? '',
  compensation_mode: j?.compensation_mode ?? 'monthly',
  min_salary: j ? String(j.min_salary) : '16000',
  max_salary: j ? String(j.max_salary) : '24000',
  daily_pay_inr: j?.daily_pay_inr ? String(j.daily_pay_inr) : '',
  per_order_pay_inr: j?.per_order_pay_inr ? String(j.per_order_pay_inr) : '',
  incentive_summary: j?.incentive_summary ?? '',
  deductions_note: j?.deductions_note ?? '',
  shift: j?.shift ?? SHIFTS[1],
  vehicle: j?.vehicle ?? VEHICLES[0],
  experience: j?.experience ?? EXPERIENCE[0],
  openings: j ? String(j.openings) : '2',
  expires_at: (j?.expires_at ?? new Date(Date.now() + 21 * 86400000).toISOString()).slice(0, 10),
  company_vehicle_provided: j?.company_vehicle_provided ?? false,
  fuel_allowance: j?.fuel_allowance ?? false,
  licence_required: j?.licence_required ?? false,
  fresher_friendly: j?.fresher_friendly ?? true,
  interview_mode: j?.interview_mode ?? 'hub_walkin',
  interview_location: j?.interview_location ?? '',
  screening_question_1: j?.screening_questions?.[0]?.question ?? '',
  screening_question_2: j?.screening_questions?.[1]?.question ?? '',
  description: j?.description ?? '',
});

const WIZARD_STEPS = [
  '1. Role & Taxonomy',
  '2. Hub Location',
  '3. Vehicle & DL',
  '4. Pay & Fuel',
  '5. Shift & Slots',
  '6. Screening & Interview',
  '7. Preview & Save',
];

function JobDialog({
  open,
  onOpenChange,
  job,
  orgId,
  orgName,
  onSuccess,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  job?: Job;
  orgId?: string;
  orgName?: string;
  onSuccess?: () => void;
}) {
  const { actions } = usePilot();
  const { session } = useSession();
  const { roleStatus } = useAuth();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [step, setStep] = useState(1);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<JobForm>({ resolver: zodResolver(jobSchema), values: toForm(job) });
  const city = form.watch('city');
  const titleVal = form.watch('title');
  const catVal = form.watch('delivery_category');
  const descVal = form.watch('description');
  const compMode = form.watch('compensation_mode');

  useEffect(() => {
    if (open) setStep(1);
  }, [open, job?.id]);

  const areas = useMemo(() => getLocalitiesForCity(city), [city]);
  const deliveryAllowed = isDeliveryJobAllowed(catVal, titleVal, descVal);
  const scamWarnings = useMemo(() => detectSuspiciousListingClaims(`${titleVal} ${descVal}`), [titleVal, descVal]);

  const applyTemplate = (tpl: (typeof JOB_TEMPLATES)[number]) => {
    form.setValue('title', tpl.title);
    form.setValue('delivery_category', tpl.delivery_category);
    form.setValue('employment_type', tpl.employment_type);
    form.setValue('delivery_mode', tpl.delivery_mode);
    form.setValue('min_salary', tpl.min_salary);
    form.setValue('max_salary', tpl.max_salary);
    form.setValue('fuel_allowance', tpl.fuel_allowance);
    form.setValue('licence_required', tpl.licence_required);
    form.setValue('description', tpl.description);
    toast({ title: 'Template applied', description: `Pre-filled "${tpl.name}" details.` });
  };

  const save = async (v: JobForm, submit: boolean) => {
    if (!isDeliveryJobAllowed(v.delivery_category, v.title, v.description)) {
      toast({
        title: 'Delivery-Only Policy',
        description: 'Only pickup, transport, or delivery roles are allowed. Standalone warehouse packers, sorters, loaders, inventory, office, sales, and telecalling jobs cannot be published.',
        variant: 'destructive',
      });
      return;
    }
    const questions: ScreeningQuestion[] = [v.screening_question_1, v.screening_question_2]
      .map((q) => (q ?? '').trim())
      .filter(Boolean)
      .map((question, idx) => ({ id: `sq-${idx + 1}`, question, required: idx === 0 }));

    const legacyCategory = mapDeliveryCodeToLegacy(v.delivery_category as DeliveryCategoryCode) as JobCategory;
    const input: JobInput = {
      title: v.title,
      category: legacyCategory,
      delivery_category: v.delivery_category as Job['delivery_category'],
      employment_type: v.employment_type as Job['employment_type'],
      delivery_mode: v.delivery_mode as Job['delivery_mode'],
      city: v.city,
      state_name: getStateForCity(v.city),
      area: v.area,
      reporting_hub: v.reporting_hub?.trim() || undefined,
      compensation_mode: v.compensation_mode,
      min_salary: Number(v.min_salary),
      max_salary: Number(v.max_salary),
      daily_pay_inr: v.daily_pay_inr ? Number(v.daily_pay_inr) : undefined,
      per_order_pay_inr: v.per_order_pay_inr ? Number(v.per_order_pay_inr) : undefined,
      incentive_summary: v.incentive_summary?.trim() || undefined,
      deductions_note: v.deductions_note?.trim() || undefined,
      shift: v.shift,
      vehicle: v.vehicle,
      company_vehicle_provided: v.company_vehicle_provided,
      fuel_allowance: v.fuel_allowance,
      licence_required: v.licence_required,
      fresher_friendly: v.fresher_friendly,
      experience: v.experience,
      openings: Number(v.openings),
      expires_at: new Date(`${v.expires_at}T23:59:00+05:30`).toISOString(),
      interview_mode: v.interview_mode,
      interview_location: v.interview_location?.trim() || undefined,
      screening_questions: questions,
      description: v.description,
    };

    if (liveMode && session) {
      if (submit) setIsSubmitting(true);
      else setIsSavingDraft(true);
      try {
        let activeJobId = job?.id;
        if (activeJobId) {
          const upd = await updateLiveJobDraft(activeJobId, input);
          if (!upd.ok) {
            toast({ title: 'Could not update draft', description: upd.error, variant: 'destructive' });
            return;
          }
        } else {
          const org = await getLiveEmployerOrg();
          const targetOrgId = org?.id || orgId;
          if (!targetOrgId) {
            toast({ title: 'Employer profile required', description: 'Complete onboarding first.', variant: 'destructive' });
            return;
          }
          const res = await createLiveJobDraft(input, targetOrgId);
          if (!res.ok || !res.data) {
            toast({ title: 'Failed to save job', description: res.error, variant: 'destructive' });
            return;
          }
          activeJobId = res.data.jobId;
        }
        if (submit) {
          if (!roleStatus.isAdmin && !roleStatus.phoneVerified) {
            toast({
              title: 'Draft saved — mobile verification required to submit',
              description: 'Verify your +91 recruiter mobile number via SMS OTP to submit delivery jobs for review.',
              variant: 'destructive',
            });
            onOpenChange(false);
            onSuccess?.();
            navigate('/verify-mobile?next=%2Femployer%2Fjobs');
            return;
          }
          const sub = await submitLiveJobDraft(activeJobId);
          if (!sub.ok) {
            if (isVerifiedMobileRequiredError(sub.error)) {
              onOpenChange(false);
              navigate('/verify-mobile?next=%2Femployer%2Fjobs');
            }
            toast({ title: 'Saved draft, submission note', description: sub.error, variant: 'destructive' });
            return;
          }
          toast({ title: 'Submitted for review', description: 'Sent cleanly to moderation queue.' });
        } else {
          toast({ title: job?.id ? 'Draft updated' : 'Draft saved', description: v.title });
        }
        onOpenChange(false);
        onSuccess?.();
      } finally {
        setIsSavingDraft(false);
        setIsSubmitting(false);
      }
      return;
    }

    const id = actions.saveJob(input, LOCAL_WORKSPACE_ID, orgName || job?.company || 'My Organization', job?.id);
    if (submit) actions.setJobStatus(id, 'pending', orgName || 'Employer');
    toast({ title: submit ? 'Submitted for review' : 'Draft saved', description: v.title });
    onOpenChange(false);
    onSuccess?.();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{job?.id ? 'Edit Delivery Job' : 'New Delivery Job Wizard'}</DialogTitle>
          <DialogDescription>Step {step} of 7 · {WIZARD_STEPS[step - 1]}</DialogDescription>
        </DialogHeader>

        {/* Quick Templates Row on Step 1 */}
        {!job?.id && step === 1 && (
          <div className="space-y-1.5 rounded-xl border bg-muted/30 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Reusable Delivery Templates</p>
            <div className="flex flex-wrap gap-1.5">
              {JOB_TEMPLATES.map((t) => (
                <Button key={t.name} type="button" size="sm" variant="outline" onClick={() => applyTemplate(t)} className="h-7 text-[11px]">
                  {t.name}
                </Button>
              ))}
            </div>
          </div>
        )}

        {/* 7-Step Wizard Pills */}
        <div className="grid grid-cols-7 gap-1">
          {WIZARD_STEPS.map((lbl, idx) => (
            <button
              key={lbl}
              type="button"
              onClick={() => setStep(idx + 1)}
              title={lbl}
              className={cn(
                'h-2 rounded-full transition-colors',
                idx + 1 === step ? 'bg-primary' : idx + 1 < step ? 'bg-signal' : 'bg-muted'
              )}
            />
          ))}
        </div>

        {!deliveryAllowed && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive" data-testid="banner-non-delivery-blocked">
            FleetWala allows genuine delivery, pickup, and transport driver roles only. Standalone warehouse packers, sorters, loaders, inventory, office, sales, and telecalling jobs are blocked.
          </div>
        )}

        {scamWarnings.length > 0 && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
            <strong>Moderation Alert:</strong> {scamWarnings.join(' ')}
          </div>
        )}

        <Form {...form}>
          <form className="space-y-4 text-xs" onSubmit={(e) => e.preventDefault()}>
            {step === 1 && (
              <div className="space-y-4">
                <FormField control={form.control} name="title" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Job Title (Delivery / Logistics Role)</FormLabel>
                    <FormControl><Input {...field} placeholder="e.g. Two-Wheeler Grocery Delivery Rider" data-testid="input-job-title" /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField control={form.control} name="delivery_category" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Delivery Category (14)</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl><SelectTrigger data-testid="select-job-category"><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>
                          {DELIVERY_CATEGORIES.map((c) => <SelectItem key={c.code} value={c.code}>{c.label}</SelectItem>)}
                        </SelectContent>
                      </Select><FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="employment_type" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Employment Type (7)</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>
                          {EMPLOYMENT_TYPES.map((t) => <SelectItem key={t.code} value={t.code}>{t.label}</SelectItem>)}
                        </SelectContent>
                      </Select><FormMessage />
                    </FormItem>
                  )} />
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField control={form.control} name="city" render={({ field }) => (
                  <FormItem>
                    <FormLabel>City / Metro Hub</FormLabel>
                    <Select value={field.value} onValueChange={(v) => { field.onChange(v); form.setValue('area', getLocalitiesForCity(v)[0] || ''); }}>
                      <FormControl><SelectTrigger data-testid="select-job-city"><SelectValue /></SelectTrigger></FormControl>
                      <SelectContent>{ALL_CITIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                    </Select><FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="area" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Locality / Area in {city}</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl><SelectTrigger data-testid="select-job-area"><SelectValue placeholder="Choose" /></SelectTrigger></FormControl>
                      <SelectContent>{areas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent>
                    </Select><FormMessage />
                  </FormItem>
                )} />
                <div className="sm:col-span-2">
                  <FormField control={form.control} name="reporting_hub" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Reporting Hub / Dark Store Landmark (Optional)</FormLabel>
                      <FormControl><Input {...field} placeholder="e.g. Dwarka Sector 12 Fulfillment Hub" /></FormControl>
                    </FormItem>
                  )} />
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField control={form.control} name="delivery_mode" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Delivery Mode (7)</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>{DELIVERY_MODES.map((m) => <SelectItem key={m.code} value={m.code}>{m.label}</SelectItem>)}</SelectContent>
                      </Select>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="vehicle" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Required Vehicle Label</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl><SelectTrigger data-testid="select-job-vehicle"><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>{VEHICLES.map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent>
                      </Select>
                    </FormItem>
                  )} />
                </div>
                <FormField control={form.control} name="company_vehicle_provided" render={({ field }) => (
                  <FormItem className="flex items-center justify-between rounded-lg border p-3">
                    <FormLabel>Company provides EV / Two-wheeler / Van</FormLabel>
                    <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                  </FormItem>
                )} />
                <FormField control={form.control} name="licence_required" render={({ field }) => (
                  <FormItem className="flex items-center justify-between rounded-lg border p-3">
                    <FormLabel>Valid Indian Driving Licence Required</FormLabel>
                    <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} data-testid="switch-job-licence_required" /></FormControl>
                  </FormItem>
                )} />
              </div>
            )}

            {step === 4 && (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-3">
                  <FormField control={form.control} name="compensation_mode" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Pay Structure</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="monthly">Fixed Monthly Salary</SelectItem>
                          <SelectItem value="daily">Daily Shift Payout</SelectItem>
                          <SelectItem value="per_order">Per-Order Variable</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="min_salary" render={({ field }) => (
                    <FormItem><FormLabel>Min Monthly Equiv (₹)</FormLabel><FormControl><Input inputMode="numeric" {...field} data-testid="input-job-min_salary" /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="max_salary" render={({ field }) => (
                    <FormItem><FormLabel>Max Monthly Equiv (₹)</FormLabel><FormControl><Input inputMode="numeric" {...field} data-testid="input-job-max_salary" /></FormControl><FormMessage /></FormItem>
                  )} />
                </div>
                {compMode === 'daily' && (
                  <FormField control={form.control} name="daily_pay_inr" render={({ field }) => (
                    <FormItem><FormLabel>Exact Daily Shift Payout (₹/day)</FormLabel><FormControl><Input inputMode="numeric" {...field} placeholder="e.g. 750" /></FormControl></FormItem>
                  )} />
                )}
                {compMode === 'per_order' && (
                  <FormField control={form.control} name="per_order_pay_inr" render={({ field }) => (
                    <FormItem><FormLabel>Base Rate Per Delivered Order (₹/order)</FormLabel><FormControl><Input inputMode="numeric" {...field} placeholder="e.g. 38" /></FormControl></FormItem>
                  )} />
                )}
                <FormField control={form.control} name="fuel_allowance" render={({ field }) => (
                  <FormItem className="flex items-center justify-between rounded-lg border p-3">
                    <FormLabel>Fuel / EV Charging Allowance Provided</FormLabel>
                    <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} data-testid="switch-job-fuel_allowance" /></FormControl>
                  </FormItem>
                )} />
                <FormField control={form.control} name="incentive_summary" render={({ field }) => (
                  <FormItem><FormLabel>Incentives / Bonus Terms (Optional)</FormLabel><FormControl><Input {...field} placeholder="e.g. ₹1,500 attendance bonus on 26 days" /></FormControl></FormItem>
                )} />
              </div>
            )}

            {step === 5 && (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField control={form.control} name="shift" render={({ field }) => (
                    <FormItem><FormLabel>Shift Window</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl><SelectTrigger data-testid="select-job-shift"><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>{SHIFTS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
                      </Select>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="experience" render={({ field }) => (
                    <FormItem><FormLabel>Experience Required</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl><SelectTrigger data-testid="select-job-experience"><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>{EXPERIENCE.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
                      </Select>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="openings" render={({ field }) => (
                    <FormItem><FormLabel>Openings</FormLabel><FormControl><Input inputMode="numeric" {...field} data-testid="input-job-openings" /></FormControl><FormMessage /></FormItem>
                  )} />
                  <FormField control={form.control} name="expires_at" render={({ field }) => (
                    <FormItem><FormLabel>Listing Closing Date</FormLabel><FormControl><Input type="date" {...field} data-testid="input-job-expires_at" /></FormControl><FormMessage /></FormItem>
                  )} />
                </div>
                <FormField control={form.control} name="fresher_friendly" render={({ field }) => (
                  <FormItem className="flex items-center justify-between rounded-lg border p-3">
                    <FormLabel>Freshers Welcome to Apply</FormLabel>
                    <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                  </FormItem>
                )} />
              </div>
            )}

            {step === 6 && (
              <div className="space-y-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField control={form.control} name="interview_mode" render={({ field }) => (
                    <FormItem><FormLabel>Interview Process Mode</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                        <SelectContent>
                          <SelectItem value="hub_walkin">Hub Walk-In Verification</SelectItem>
                          <SelectItem value="phone">Phone Call Screening</SelectItem>
                          <SelectItem value="in_person">In-Person Office Meet</SelectItem>
                          <SelectItem value="video">Video Call</SelectItem>
                        </SelectContent>
                      </Select>
                    </FormItem>
                  )} />
                  <FormField control={form.control} name="interview_location" render={({ field }) => (
                    <FormItem><FormLabel>Hub / Interview Note</FormLabel><FormControl><Input {...field} placeholder="e.g. 10 AM – 4 PM Mon-Sat" /></FormControl></FormItem>
                  )} />
                </div>
                <FormField control={form.control} name="screening_question_1" render={({ field }) => (
                  <FormItem><FormLabel>Screening Question 1 (Required on Apply, Optional)</FormLabel><FormControl><Input {...field} placeholder="e.g. Do you have an Android phone with 4G data?" /></FormControl></FormItem>
                )} />
                <FormField control={form.control} name="screening_question_2" render={({ field }) => (
                  <FormItem><FormLabel>Screening Question 2 (Optional)</FormLabel><FormControl><Input {...field} placeholder="e.g. Which zones in this city do you know best?" /></FormControl></FormItem>
                )} />
              </div>
            )}

            {step === 7 && (
              <div className="space-y-3">
                <FormField control={form.control} name="description" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Role &amp; Route Description (Min 10 chars, Zero Fees)</FormLabel>
                    <FormControl>
                      <Textarea rows={4} {...field} placeholder="Explain delivery beat, parcel weight/type, payout schedule..." data-testid="input-job-description" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <div className="rounded-xl border bg-muted/30 p-3 space-y-1">
                  <p className="font-bold text-foreground">Summary Preview</p>
                  <p>{titleVal || 'Untitled role'} · {deliveryCategoryLabel(catVal, 'en')}</p>
                  <p className="text-muted-foreground">{form.watch('area') || 'Locality'}, {city} · ₹{form.watch('min_salary')}–₹{form.watch('max_salary')}</p>
                </div>
              </div>
            )}
          </form>
        </Form>

        <DialogFooter className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <div className="flex gap-2">
            {step > 1 && (
              <Button type="button" variant="ghost" onClick={() => setStep((s) => Math.max(1, s - 1))}>Back</Button>
            )}
            {step < 7 && (
              <Button type="button" variant="outline" onClick={() => setStep((s) => Math.min(7, s + 1))}>Next Step</Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={isSavingDraft || isSubmitting || !deliveryAllowed}
              onClick={form.handleSubmit((v) => save(v, false), (errs) => {
                const firstKey = Object.keys(errs)[0];
                const stepMap: Record<string, number> = {
                  title: 1, delivery_category: 1, employment_type: 1,
                  city: 2, area: 2,
                  delivery_mode: 3, vehicle: 3,
                  min_salary: 4, max_salary: 4,
                  shift: 5, experience: 5, openings: 5, expires_at: 5,
                  description: 7,
                };
                if (firstKey && stepMap[firstKey]) setStep(stepMap[firstKey]);
                const firstMsg = (errs as Record<string, { message?: string }>)[firstKey]?.message || 'Complete required fields cleanly.';
                toast({ title: 'Validation needed', description: firstMsg, variant: 'destructive' });
              })}
              data-testid="button-save-draft"
            >
              {isSavingDraft ? 'Saving...' : 'Save Draft'}
            </Button>
            <Button
              disabled={isSavingDraft || isSubmitting || !deliveryAllowed}
              onClick={form.handleSubmit((v) => save(v, true), (errs) => {
                const firstKey = Object.keys(errs)[0];
                const stepMap: Record<string, number> = {
                  title: 1, delivery_category: 1, employment_type: 1,
                  city: 2, area: 2,
                  delivery_mode: 3, vehicle: 3,
                  min_salary: 4, max_salary: 4,
                  shift: 5, experience: 5, openings: 5, expires_at: 5,
                  description: 7,
                };
                if (firstKey && stepMap[firstKey]) setStep(stepMap[firstKey]);
                const firstMsg = (errs as Record<string, { message?: string }>)[firstKey]?.message || 'Complete required fields cleanly.';
                toast({ title: 'Validation needed', description: firstMsg, variant: 'destructive' });
              })}
              data-testid="button-submit-job"
            >
              {isSubmitting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
              Submit for Review
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const JOB_STATUS_TABS: (JobStatus | 'all' | 'flagged')[] = ['all', 'draft', 'pending', 'approved', 'paused', 'closed', 'rejected', 'flagged'];

export function EmployerJobs() {
  const { jobs, apps, actions, liveOrg, orgName, isLive, loading, refreshLive } = useEmployer();
  const { roleStatus } = useAuth();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const recruiterMobileMissing = isLive && !roleStatus.isAdmin && !roleStatus.phoneVerified;
  const [filter, setFilter] = useState<JobStatus | 'all' | 'flagged'>('all');
  const [editing, setEditing] = useState<Job | undefined>();
  const [open, setOpen] = useState(false);

  const list = jobs.filter((j) => {
    if (filter === 'all') return true;
    if (filter === 'flagged') return Boolean(j.is_flagged);
    return j.status === filter;
  });

  const handleNewJobClick = () => {
    if (isLive && !liveOrg) {
      toast({ title: 'Employer profile required', description: 'Complete employer onboarding first.', variant: 'destructive' });
      return;
    }
    setEditing(undefined);
    setOpen(true);
  };

  const handleDuplicate = (j: Job) => {
    setEditing({ ...j, id: '', title: `${j.title} (Copy)`, status: 'draft' });
    setOpen(true);
  };

  const act = async (j: Job, s: JobStatus, msg: string) => {
    if (isLive) {
      if ((s === 'pending' || s === 'approved') && !roleStatus.isAdmin && !roleStatus.phoneVerified) {
        toast({ title: 'Recruiter mobile verification required', description: 'Verify your +91 mobile number before submitting or resuming jobs.' });
        navigate('/verify-mobile?next=%2Femployer%2Fjobs');
        return;
      }
      const res =
        s === 'pending'
          ? await submitLiveJobDraft(j.id)
          : await updateLiveEmployerJobState(j.id, s === 'paused' ? 'pause' : s === 'approved' ? 'resume' : 'close');
      if (!res.ok) {
        if (isVerifiedMobileRequiredError(res.error)) {
          navigate('/verify-mobile?next=%2Femployer%2Fjobs');
        }
        toast({ title: 'Action failed', description: res.error, variant: 'destructive' });
        return;
      }
      refreshLive();
      toast({ title: msg, description: j.title });
      return;
    }
    actions.setJobStatus(j.id, s, orgName);
    toast({ title: msg, description: j.title });
  };

  return (
    <div>
      {isLive && !loading && !liveOrg && <OrgRequiredBanner />}
      {recruiterMobileMissing && <RecruiterMobileRequiredBanner returnPath="/employer/jobs" />}
      <PageHeader
        eyebrow={orgName}
        title="Delivery Jobs"
        description="Use the 7-step delivery wizard, reusable templates, or duplicate past listings. Submitted jobs publish after moderation."
        actions={<Button onClick={handleNewJobClick} data-testid="button-new-job"><Plus className="mr-1.5 h-4 w-4" /> New job</Button>}
      />

      <div className="scrollbar-none mb-4 flex gap-1.5 overflow-x-auto pb-1">
        {JOB_STATUS_TABS.map((s) => {
          const count = s === 'all' ? jobs.length : s === 'flagged' ? jobs.filter((j) => j.is_flagged).length : jobs.filter((j) => j.status === s).length;
          return (
            <button
              key={s}
              onClick={() => setFilter(s)}
              className={cn('shrink-0 rounded-full border px-3 py-1 text-xs font-medium capitalize', filter === s ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}
              data-testid={`filter-job-${s}`}
            >
              {s} <span className="font-mono opacity-75">({count})</span>
            </button>
          );
        })}
      </div>

      {list.length === 0 ? (
        <EmptyState icon={Briefcase} title="No jobs in this filter" body="Create a new delivery opening or switch tabs." action={<Button onClick={handleNewJobClick}>Post Delivery Job</Button>} />
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="grid gap-3 md:hidden">
            {list.map((j) => (
              <article key={j.id} className="rounded-xl border bg-card p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-sm">{j.title}</p>
                    <p className="text-xs text-muted-foreground">{j.area}, {j.city} · {salaryRange(j)}</p>
                  </div>
                  <StatusPill status={j.status} />
                </div>
                <div className="flex flex-wrap gap-1.5 pt-2 border-t">
                  <Button size="sm" variant="outline" onClick={() => handleDuplicate(j)} className="h-7 text-xs"><Copy className="mr-1 h-3 w-3" /> Duplicate</Button>
                  {j.status === 'draft' && <Button size="sm" variant="outline" onClick={() => { setEditing(j); setOpen(true); }} className="h-7 text-xs">Edit</Button>}
                  {j.status === 'draft' && <Button size="sm" onClick={() => act(j, 'pending', 'Submitted')} className="h-7 text-xs">Submit</Button>}
                  {j.status === 'approved' && <Button size="sm" variant="outline" onClick={() => act(j, 'paused', 'Paused')} className="h-7 text-xs">Pause</Button>}
                  {j.status === 'paused' && <Button size="sm" variant="outline" onClick={() => act(j, 'approved', 'Resumed')} className="h-7 text-xs">Resume</Button>}
                </div>
              </article>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-hidden rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Job</TableHead>
                  <TableHead>Pay</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Applicants</TableHead>
                  <TableHead>Closes</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.map((j) => (
                  <TableRow key={j.id} data-testid={`row-job-${j.id}`}>
                    <TableCell>
                      <p className="font-semibold">{j.title}</p>
                      <p className="text-xs text-muted-foreground">{j.area}, {j.city} · {deliveryCategoryLabel(j.delivery_category ?? j.category, 'en')}</p>
                      {j.moderation_note && <p className="mt-1 text-xs text-amber-700">{j.moderation_note}</p>}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{salaryRange(j)}</TableCell>
                    <TableCell><StatusPill status={j.status} testId={`status-job-${j.id}`} /></TableCell>
                    <TableCell className="font-mono text-xs">{apps.filter((a) => a.job_id === j.id).length}</TableCell>
                    <TableCell className="text-xs">{istDate(j.expires_at)}</TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="ghost" title="Duplicate as draft" onClick={() => handleDuplicate(j)}><Copy className="h-3.5 w-3.5" /></Button>
                        {j.status === 'draft' && (
                          <>
                            <Button size="sm" variant="ghost" onClick={() => { setEditing(j); setOpen(true); }} aria-label="Edit" data-testid={`button-edit-${j.id}`}><Pencil className="h-4 w-4" /></Button>
                            <Button size="sm" onClick={() => act(j, 'pending', 'Submitted for review')} data-testid={`button-submit-${j.id}`}>Submit</Button>
                            {!isLive && (
                              <AlertDialog>
                                <AlertDialogTrigger asChild><Button size="sm" variant="ghost" aria-label="Delete draft" data-testid={`button-delete-${j.id}`}><Trash2 className="h-4 w-4 text-destructive" /></Button></AlertDialogTrigger>
                                <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete draft?</AlertDialogTitle><AlertDialogDescription>{j.title}</AlertDialogDescription></AlertDialogHeader>
                                  <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => actions.deleteJob(j.id)} data-testid="button-confirm-delete">Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
                              </AlertDialog>
                            )}
                          </>
                        )}
                        {j.status === 'approved' && <Button size="sm" variant="outline" onClick={() => act(j, 'paused', 'Paused')} data-testid={`button-pause-${j.id}`}><Pause className="mr-1 h-3.5 w-3.5" />Pause</Button>}
                        {j.status === 'paused' && <Button size="sm" variant="outline" onClick={() => act(j, 'approved', 'Resumed')} data-testid={`button-resume-${j.id}`}><Play className="mr-1 h-3.5 w-3.5" />Resume</Button>}
                        {(j.status === 'approved' || j.status === 'paused') && <Button size="sm" variant="ghost" onClick={() => act(j, 'closed', 'Closed')} data-testid={`button-close-${j.id}`}><XCircle className="mr-1 h-3.5 w-3.5" />Close</Button>}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <JobDialog open={open} onOpenChange={setOpen} job={editing} orgId={liveOrg?.id} orgName={orgName} onSuccess={refreshLive} />
    </div>
  );
}

const NEXT: Record<AppStatus, AppStatus[]> = {
  applied: ['viewed', 'shortlisted', 'rejected'],
  viewed: ['shortlisted', 'rejected'],
  shortlisted: ['interview_scheduled', 'selected', 'hired', 'rejected'],
  interview_scheduled: ['selected', 'hired', 'rejected'],
  selected: ['hired', 'rejected'],
  hired: ['joined'],
  joined: [],
  rejected: [],
  withdrawn: [],
};

const PIPELINE_COLUMNS: AppStatus[] = ['applied', 'viewed', 'shortlisted', 'interview_scheduled', 'selected', 'hired', 'joined'];
const NOTES_STORAGE_KEY = 'fleetwala.v2.recruiter_notes';

export function EmployerApplicants() {
  const { state, jobs, apps, actions, orgName, isLive, refreshLive } = useEmployer();
  const { roleStatus } = useAuth();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const recruiterMobileMissing = isLive && !roleStatus.isAdmin && !roleStatus.phoneVerified;
  const [jobFilter, setJobFilter] = useState('all');
  const [viewMode, setViewMode] = useState<'list' | 'pipeline'>('list');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [notesMap, setNotesMap] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem(NOTES_STORAGE_KEY) || '{}'); } catch { return {}; }
  });
  const [noteAppId, setNoteAppId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [inviteApp, setInviteApp] = useState<{ id: string; label: string; jobTitle: string } | null>(null);

  const [scheduleApp, setScheduleApp] = useState<{ id: string; label: string; jobTitle: string } | null>(null);
  const [schedDate, setSchedDate] = useState(() => new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  const [schedMode, setSchedMode] = useState<'in_person' | 'phone' | 'video' | 'hub_walkin'>('hub_walkin');
  const [schedLoc, setSchedLoc] = useState('');
  const [schedInterviewer, setSchedInterviewer] = useState('');
  const [schedNote, setSchedNote] = useState('');
  const [schedBusy, setSchedBusy] = useState(false);

  const list = apps
    .filter((a) => jobFilter === 'all' || a.job_id === jobFilter)
    .sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));

  const savePrivateNote = () => {
    if (!noteAppId) return;
    const next = { ...notesMap, [noteAppId]: noteDraft.trim() };
    setNotesMap(next);
    try { localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    setNoteAppId(null);
    toast({ title: 'Private recruiter note saved', description: 'Visible only inside your employer workspace.' });
  };

  const handleStatusChange = async (appId: string, status: AppStatus, label: string) => {
    if (isLive) {
      if (recruiterMobileMissing) {
        toast({ title: 'Mobile verification required', description: 'Verify your +91 recruiter mobile before advancing candidate stages.' });
        navigate('/verify-mobile?next=%2Femployer%2Fapplicants');
        return;
      }
      const res = await setLiveApplicationStatus(appId, status);
      if (!res.ok) {
        if (isVerifiedMobileRequiredError(res.error)) navigate('/verify-mobile?next=%2Femployer%2Fapplicants');
        toast({ title: 'Could not update stage', description: res.error, variant: 'destructive' });
        return;
      }
      refreshLive();
      toast({ title: `Updated to ${status.replace('_', ' ')}`, description: label });
      return;
    }
    actions.setAppStatus(appId, status);
    toast({ title: `Updated to ${status.replace('_', ' ')}`, description: label });
  };

  const handleBulkShortlist = async () => {
    if (isLive && recruiterMobileMissing) {
      toast({ title: 'Mobile verification required', description: 'Verify your +91 recruiter mobile before shortlisting candidates.' });
      navigate('/verify-mobile?next=%2Femployer%2Fapplicants');
      return;
    }
    const batch = selectedIds.slice(0, 25);
    for (const id of batch) {
      if (isLive) await setLiveApplicationStatus(id, 'shortlisted');
      else actions.setAppStatus(id, 'shortlisted');
    }
    setSelectedIds([]);
    refreshLive();
    toast({ title: `Shortlisted ${batch.length} applicant(s)` });
  };

  const handleScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleApp || !schedLoc.trim()) return;
    if (isLive && recruiterMobileMissing) {
      toast({ title: 'Mobile verification required', description: 'Verify your +91 recruiter mobile before scheduling interviews.' });
      navigate('/verify-mobile?next=%2Femployer%2Fapplicants');
      return;
    }
    setSchedBusy(true);
    const res = await scheduleLiveInterview({
      applicationId: scheduleApp.id,
      scheduledAt: new Date(schedDate).toISOString(),
      mode: schedMode,
      locationOrDetails: schedLoc.trim(),
      interviewerName: schedInterviewer.trim() || undefined,
      note: schedNote.trim() || undefined,
    });
    setSchedBusy(false);
    if (!res.ok) {
      if (isVerifiedMobileRequiredError(res.error)) navigate('/verify-mobile?next=%2Femployer%2Fapplicants');
      toast({ title: 'Could not schedule interview', description: res.error, variant: 'destructive' });
      return;
    }
    toast({ title: 'Interview scheduled', description: `${scheduleApp.label} notified cleanly.` });
    setScheduleApp(null);
    setSchedLoc('');
    setSchedNote('');
    refreshLive();
  };

  return (
    <div className="space-y-4">
      {recruiterMobileMissing && <RecruiterMobileRequiredBanner returnPath="/employer/applicants" />}
      <PageHeader
        eyebrow={orgName}
        title="Applicants & Hiring Pipeline"
        description="Manage candidates cleanly across 7 hiring stages with private recruiter notes, interviews, and chat."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border bg-card p-0.5">
              <button type="button" onClick={() => setViewMode('list')} className={cn('rounded-md px-2.5 py-1 text-xs font-semibold', viewMode === 'list' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}>
                List
              </button>
              <button type="button" onClick={() => setViewMode('pipeline')} className={cn('inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold', viewMode === 'pipeline' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}>
                <Kanban className="h-3.5 w-3.5" /> Pipeline
              </button>
            </div>
            <Select value={jobFilter} onValueChange={setJobFilter}>
              <SelectTrigger className="w-52 text-xs" data-testid="select-applicant-job"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All delivery jobs</SelectItem>
                {jobs.map((j) => <SelectItem key={j.id} value={j.id}>{j.title}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        }
      />

      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-primary/5 px-4 py-2.5 text-xs">
          <span className="font-semibold">{selectedIds.length} applicant(s) selected (max 25 bulk action)</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setSelectedIds([])}>Clear</Button>
            <Button size="sm" onClick={handleBulkShortlist}>Shortlist Selected</Button>
          </div>
        </div>
      )}

      {list.length === 0 ? (
        <EmptyState icon={ListChecks} title="No applicants yet" body="Applicants appear once your delivery job is approved and workers apply." />
      ) : viewMode === 'pipeline' ? (
        <div className="flex gap-3 overflow-x-auto pb-3">
          {PIPELINE_COLUMNS.map((stage) => {
            const colApps = list.filter((a) => a.status === stage);
            return (
              <div key={stage} className="w-64 shrink-0 rounded-xl border bg-card/70 p-3 space-y-2.5">
                <div className="flex items-center justify-between border-b pb-2">
                  <span className="text-xs font-bold capitalize">{stage.replace('_', ' ')}</span>
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">{colApps.length}</span>
                </div>
                {colApps.length === 0 ? (
                  <p className="py-6 text-center text-[11px] text-muted-foreground">Empty stage</p>
                ) : (
                  colApps.map((a) => {
                    const isLiveApp = 'candidate_code' in a;
                    const label = isLiveApp ? (a as LiveApplicant).candidate_code : (state.candidates.find((x) => x.id === a.candidate_id)?.code || 'FW-APPLICANT');
                    const jobTitle = isLiveApp ? (a as LiveApplicant).job_title : (jobs.find((j) => j.id === a.job_id)?.title || 'Role');
                    return (
                      <div key={a.id} className="rounded-lg border bg-card p-3 text-xs space-y-2 shadow-xs">
                        <p className="font-mono font-bold">{label}</p>
                        <p className="truncate text-muted-foreground">{jobTitle}</p>
                        <div className="flex flex-wrap gap-1 pt-1">
                          {NEXT[a.status].slice(0, 2).map((nextStage) => (
                            <Button
                              key={nextStage}
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[10px] capitalize"
                              onClick={() => handleStatusChange(a.id, nextStage, label)}
                            >
                              → {nextStage.replace('_', ' ')}
                            </Button>
                          ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8" />
                <TableHead>Candidate</TableHead>
                <TableHead className="hidden md:table-cell">Job</TableHead>
                <TableHead className="hidden md:table-cell">Applied</TableHead>
                <TableHead>Stage</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((a) => {
                const isLiveApp = 'candidate_code' in a;
                const label = isLiveApp ? (a as LiveApplicant).candidate_code : (state.candidates.find((x) => x.id === a.candidate_id)?.code || 'FW-APPLICANT');
                const detail = isLiveApp ? (a as LiveApplicant).worker_summary : `${state.profile.area || 'Local'} · ${state.profile.experience} · ${state.profile.vehicle}`;
                const jobTitle = isLiveApp ? (a as LiveApplicant).job_title : (jobs.find((j) => j.id === a.job_id)?.title || 'Logistics Role');
                const note = notesMap[a.id];
                const checked = selectedIds.includes(a.id);

                return (
                  <TableRow key={a.id} data-testid={`row-applicant-${a.id}`}>
                    <TableCell>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => setSelectedIds((prev) => e.target.checked ? [...prev, a.id] : prev.filter((x) => x !== a.id))}
                        aria-label={`Select ${label}`}
                      />
                    </TableCell>
                    <TableCell>
                      <p className="font-mono font-bold text-xs">{label}</p>
                      <p className="text-xs text-muted-foreground">{detail}</p>
                      {note && <p className="mt-1 text-[11px] text-primary">Note: {note}</p>}
                    </TableCell>
                    <TableCell className="hidden text-xs md:table-cell">{jobTitle}</TableCell>
                    <TableCell className="hidden text-xs md:table-cell">{ago(a.created_at)}</TableCell>
                    <TableCell><StatusPill status={a.status} testId={`status-applicant-${a.id}`} /></TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-end items-center gap-1">
                        <Button
                          size="sm"
                          variant="ghost"
                          title="Private recruiter note"
                          onClick={() => { setNoteAppId(a.id); setNoteDraft(note || ''); }}
                        >
                          <StickyNote className="h-3.5 w-3.5" />
                        </Button>
                        {(a.status === 'applied' || a.status === 'viewed') && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              if (isLive && recruiterMobileMissing) {
                                toast({ title: 'Mobile verification required', description: 'Verify your +91 recruiter mobile before inviting candidates.' });
                                navigate('/verify-mobile?next=%2Femployer%2Fapplicants');
                                return;
                              }
                              setInviteApp({ id: a.id, label, jobTitle });
                            }}
                            data-testid={`button-invite-app-${a.id}`}
                          >
                            <Mail className="mr-1 h-3.5 w-3.5" /> Invite
                          </Button>
                        )}
                        {isLive && ['shortlisted', 'interview_scheduled', 'viewed'].includes(a.status) && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              if (recruiterMobileMissing) {
                                toast({ title: 'Mobile verification required', description: 'Verify your +91 recruiter mobile before scheduling interviews.' });
                                navigate('/verify-mobile?next=%2Femployer%2Fapplicants');
                                return;
                              }
                              setScheduleApp({ id: a.id, label, jobTitle });
                            }}
                          >
                            <CalendarClock className="mr-1 h-3.5 w-3.5" /> Interview
                          </Button>
                        )}
                        {['shortlisted', 'interview_scheduled', 'selected', 'hired', 'joined'].includes(a.status) && (
                          <Link href="/employer/messages">
                            <Button size="sm" variant="secondary" data-testid={`button-chat-app-${a.id}`}>
                              <MessageSquare className="mr-1 h-3.5 w-3.5" /> Chat
                            </Button>
                          </Link>
                        )}
                        {NEXT[a.status].map((s) => (
                          <Button
                            key={s}
                            size="sm"
                            variant={s === 'rejected' ? 'ghost' : 'outline'}
                            className="capitalize text-xs"
                            onClick={() => handleStatusChange(a.id, s, label)}
                            data-testid={`button-${s}-${a.id}`}
                          >
                            {s === 'viewed' ? 'Viewed' : s.replace('_', ' ')}
                          </Button>
                        ))}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Private Recruiter Note Dialog */}
      <Dialog open={Boolean(noteAppId)} onOpenChange={(o) => !o && setNoteAppId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Private Recruiter Note</DialogTitle>
            <DialogDescription>Saved for hiring team context only — never shown to workers.</DialogDescription>
          </DialogHeader>
          <Textarea rows={3} value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} placeholder="Screening notes, route familiarity, shift fit..." />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNoteAppId(null)}>Cancel</Button>
            <Button onClick={savePrivateNote}>Save Note</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Schedule Interview Dialog */}
      <Dialog open={Boolean(scheduleApp)} onOpenChange={(o) => !o && setScheduleApp(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Schedule Interview · {scheduleApp?.label}</DialogTitle>
            <DialogDescription>{scheduleApp?.jobTitle}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleScheduleSubmit} className="space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Date &amp; Time</Label>
                <Input type="datetime-local" value={schedDate} onChange={(e) => setSchedDate(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Interview Mode</Label>
                <Select value={schedMode} onValueChange={(v) => setSchedMode(v as typeof schedMode)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="hub_walkin">Hub Walk-In</SelectItem>
                    <SelectItem value="in_person">Office Meet</SelectItem>
                    <SelectItem value="phone">Phone Screening</SelectItem>
                    <SelectItem value="video">Video Call</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Hub Address / Call Instructions</Label>
              <Input value={schedLoc} onChange={(e) => setSchedLoc(e.target.value)} placeholder="e.g. Dwarka Sector 12 Hub Gate 2" required />
            </div>
            <div className="space-y-1">
              <Label>Interviewer Name (Optional)</Label>
              <Input value={schedInterviewer} onChange={(e) => setSchedInterviewer(e.target.value)} placeholder="e.g. Hub Supervisor" />
            </div>
            <div className="space-y-1">
              <Label>Note for Candidate (Optional)</Label>
              <Textarea rows={2} value={schedNote} onChange={(e) => setSchedNote(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setScheduleApp(null)}>Cancel</Button>
              <Button type="submit" disabled={schedBusy}>{schedBusy ? 'Scheduling...' : 'Send Interview Invite'}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <InviteApplicantDialog app={inviteApp} open={Boolean(inviteApp)} onOpenChange={(o) => { if (!o) setInviteApp(null); }} onSuccess={refreshLive} />
    </div>
  );
}

function InviteApplicantDialog({
  app,
  open,
  onOpenChange,
  onSuccess,
}: {
  app: { id: string; label: string; jobTitle: string } | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSuccess?: () => void;
}) {
  const { toast } = useToast();
  const [message, setMessage] = useState('Hi, we reviewed your application on FleetWala and would like to invite you to discuss our delivery role.');
  const [sending, setSending] = useState(false);
  if (!app) return null;

  const handleSend = async () => {
    setSending(true);
    try {
      const res = await createLiveApplicationInvitation(app.id, message.trim());
      if (!res.ok) {
        toast({ title: 'Invitation failed', description: res.error, variant: 'destructive' });
        return;
      }
      toast({ title: 'Invitation sent', description: `${app.label} invited for ${app.jobTitle}.` });
      onOpenChange(false);
      onSuccess?.();
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send Hiring Invitation</DialogTitle>
          <DialogDescription>Invite {app.label} for &ldquo;{app.jobTitle}&rdquo;.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2 text-xs">
          <Label htmlFor="inv-app-note">Invitation Message</Label>
          <Textarea id="inv-app-note" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={1000} rows={4} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>Cancel</Button>
          <Button onClick={handleSend} disabled={sending} data-testid="button-confirm-app-invite">
            {sending && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Send Invitation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function InviteCandidateDialog({
  candidate,
  open,
  onOpenChange,
  jobs,
}: {
  candidate: Candidate | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  jobs: Job[];
}) {
  const { toast } = useToast();
  const [selectedJobId, setSelectedJobId] = useState('general');
  const [message, setMessage] = useState('Hi, we saw your delivery profile on FleetWala and want to discuss an opening in your area.');
  const [sending, setSending] = useState(false);
  if (!candidate) return null;

  const handleSend = async () => {
    setSending(true);
    try {
      const jobId = selectedJobId === 'general' ? null : selectedJobId;
      const res = await createLiveCandidateInvitation(candidate.id, jobId, message.trim());
      if (!res.ok) {
        toast({ title: 'Invitation failed', description: res.error, variant: 'destructive' });
        return;
      }
      toast({ title: 'Invitation sent', description: `${candidate.code} notified cleanly.` });
      onOpenChange(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Invite Candidate {candidate.code}</DialogTitle>
          <DialogDescription>{candidate.area} · {candidate.experience} · {candidate.vehicle}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 text-xs">
          <div className="space-y-1">
            <Label>Job Opening</Label>
            <Select value={selectedJobId} onValueChange={setSelectedJobId}>
              <SelectTrigger data-testid="select-invite-job"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="general">General Delivery Role</SelectItem>
                {jobs.map((j) => <SelectItem key={j.id} value={j.id}>{j.title}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Message</Label>
            <Textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} data-testid="input-invite-message" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>Cancel</Button>
          <Button disabled={sending} onClick={handleSend} data-testid="button-confirm-invite">Send Invitation</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const SAVED_CANDIDATES_KEY = 'fleetwala.v2.saved_candidates';

export function EmployerCandidates() {
  const { state, jobs, orgName, isLive } = useEmployer();
  const { session } = useSession();
  const { roleStatus } = useAuth();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const recruiterMobileMissing = isLive && !roleStatus.isAdmin && !roleStatus.phoneVerified;
  const [city, setCity] = useState('Delhi NCR');
  const [area, setArea] = useState('all');
  const [savedOnly, setSavedOnly] = useState(false);
  const [compareJobId, setCompareJobId] = useState<string>('none');
  const [liveCandidates, setLiveCandidates] = useState<Candidate[] | null>(null);
  const [inviting, setInviting] = useState<Candidate | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(SAVED_CANDIDATES_KEY) || '[]'); } catch { return []; }
  });

  useEffect(() => {
    if (liveMode && session) {
      discoverLiveCandidates(city === 'all' ? undefined : city, area === 'all' ? undefined : area).then((data) => {
        setLiveCandidates(data ?? []);
      });
    }
  }, [session, city, area]);

  const availableAreas = useMemo(() => (city === 'all' ? [] : getLocalitiesForCity(city)), [city]);
  const compareJob = useMemo(() => jobs.find((j) => j.id === compareJobId) ?? null, [jobs, compareJobId]);

  const toggleSaveCandidate = (id: string) => {
    const next = savedIds.includes(id) ? savedIds.filter((x) => x !== id) : [...savedIds, id];
    setSavedIds(next);
    try { localStorage.setItem(SAVED_CANDIDATES_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    toast({ title: savedIds.includes(id) ? 'Removed from saved' : 'Candidate saved to shortlist' });
  };

  const candidatesSource = liveMode ? (liveCandidates ?? []) : state.candidates;
  const list = useMemo(() => {
    return candidatesSource
      .filter((c) => {
        if (savedOnly && !savedIds.includes(c.id)) return false;
        if (city !== 'all' && !locationMatchesQuery(c.city, c.area, city)) return false;
        if (area !== 'all' && !locationMatchesQuery(c.city, c.area, area)) return false;
        return true;
      })
      .map((c) => {
        if (!compareJob) return { candidate: c, matchScore: null as number | null };
        const pseudoWorker: WorkerProfile = {
          first_name: c.code,
          city: c.city,
          area: c.area,
          experience: c.experience,
          vehicle: c.vehicle,
          own_vehicle: c.own_vehicle,
          has_driving_licence: c.has_driving_licence ?? true,
          available: c.available,
          discoverable: true,
        };
        return { candidate: c, matchScore: evaluateJobMatch(pseudoWorker, compareJob).score };
      })
      .sort((a, b) => (b.matchScore ?? 0) - (a.matchScore ?? 0));
  }, [candidatesSource, city, area, savedOnly, savedIds, compareJob]);

  return (
    <div className="space-y-4">
      {recruiterMobileMissing && <RecruiterMobileRequiredBanner returnPath="/employer/candidates" />}
      <PageHeader
        eyebrow={`${orgName} · employer`}
        title="Find Candidates"
        description="Anonymised cards of delivery workers who opted in to discovery. Compare against any open role cleanly."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={city} onValueChange={(v) => { setCity(v); setArea('all'); }}>
              <SelectTrigger className="w-40 text-xs" data-testid="select-candidate-city"><SelectValue placeholder="Region" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All India</SelectItem>
                {ALL_CITIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>

            {availableAreas.length > 0 && (
              <Select value={area} onValueChange={setArea}>
                <SelectTrigger className="w-40 text-xs" data-testid="select-candidate-area"><SelectValue placeholder="Locality" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All {city} Areas</SelectItem>
                  {availableAreas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
                </SelectContent>
              </Select>
            )}

            <Select value={compareJobId} onValueChange={setCompareJobId}>
              <SelectTrigger className="w-48 text-xs"><SelectValue placeholder="Compare with job..." /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No job comparison</SelectItem>
                {jobs.map((j) => <SelectItem key={j.id} value={j.id}>Compare: {j.title}</SelectItem>)}
              </SelectContent>
            </Select>

            <Button size="sm" variant={savedOnly ? 'default' : 'outline'} onClick={() => setSavedOnly(!savedOnly)} className="text-xs">
              <Bookmark className="mr-1 h-3.5 w-3.5" /> Saved ({savedIds.length})
            </Button>
          </div>
        }
      />

      <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-signal shrink-0" />
          <span>
            <strong>Privacy Protection:</strong> Candidates appear under cryptographic handles (e.g. <code>FW-492E4A</code>) to protect worker phone numbers and identity until invited or unlocked.
          </span>
        </span>
        <Link href="/employer/applicants" className="font-semibold text-primary underline shrink-0">Go to Applicants →</Link>
      </div>

      {list.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title={`No discoverable candidates in ${area !== 'all' ? area : city !== 'all' ? city : 'this view'}`}
          body="Workers must enable discoverability in their profile to appear here."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {list.map(({ candidate: c, matchScore }) => {
            const isSaved = savedIds.includes(c.id);
            return (
              <article key={c.id} className="rise rounded-xl border bg-card p-4 space-y-3 shadow-xs" data-testid={`card-candidate-${c.id}`}>
                <div className="flex items-center justify-between gap-1">
                  <span className="rounded bg-sidebar px-2 py-1 font-mono text-xs font-bold text-accent">{c.code}</span>
                  <div className="flex items-center gap-1">
                    {matchScore !== null && (
                      <span className="rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">{matchScore}% fit</span>
                    )}
                    <button type="button" onClick={() => toggleSaveCandidate(c.id)} aria-label="Bookmark candidate" className="p-1 text-muted-foreground hover:text-primary">
                      {isSaved ? <BookmarkCheck className="h-4 w-4 text-primary" /> : <Bookmark className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <p className="text-sm font-semibold">{c.area}, {c.city}</p>
                  <p className="text-xs text-muted-foreground">{c.experience} · {c.vehicle}{c.own_vehicle ? ' (own)' : ''}</p>
                </div>
                <div className="flex flex-wrap gap-1">{c.skills.map((s) => <span key={s} className="rounded bg-muted px-1.5 py-0.5 text-[11px]">{s}</span>)}</div>
                <div className="flex items-center justify-between border-t border-dashed pt-3">
                  <span className={cn('text-xs font-medium', c.available ? 'text-signal' : 'text-muted-foreground')}>{c.available ? 'Available now' : 'Not immediate'}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (recruiterMobileMissing) {
                        toast({ title: 'Mobile verification required', description: 'Verify your +91 recruiter mobile before inviting candidates.' });
                        navigate('/verify-mobile?next=%2Femployer%2Fcandidates');
                        return;
                      }
                      setInviting(c);
                    }}
                    data-testid={`button-invite-${c.id}`}
                  >
                    <Send className="mr-1 h-3.5 w-3.5" /> Invite
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <InviteCandidateDialog candidate={inviting} open={Boolean(inviting)} onOpenChange={(o) => { if (!o) setInviting(null); }} jobs={jobs} />
    </div>
  );
}

export function EmployerInterviews() {
  const { interviews, orgName, refreshLive } = useEmployer();
  const { toast } = useToast();

  const updateOutcome = async (id: string, status: 'completed' | 'cancelled' | 'no_show') => {
    const res = await updateLiveInterviewOutcome(id, status);
    if (!res.ok) {
      toast({ title: 'Could not update interview', description: res.error, variant: 'destructive' });
      return;
    }
    toast({ title: `Interview marked ${status.replace('_', ' ')}` });
    refreshLive();
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow={`${orgName} · employer`}
        title="Scheduled Interviews"
        description="Schedule interviews from the Applicants pipeline and record final outcomes."
      />
      {interviews.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No interviews scheduled yet"
          body="Open any shortlisted applicant and tap Interview to assign a hub walk-in, phone, or video slot."
          action={<Link href="/employer/applicants" className="font-semibold text-primary underline">Go to Applicants</Link>}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {interviews.map((iv) => (
            <article key={iv.id} className="rounded-xl border bg-card p-4 space-y-3 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono font-bold text-xs text-primary">{iv.candidate_code || 'Candidate'}</p>
                  <p className="font-bold text-sm">{iv.job_title}</p>
                </div>
                <StatusPill status={iv.status} />
              </div>
              <div className="text-xs space-y-1 text-muted-foreground">
                <p><strong>Time:</strong> {istStamp(iv.scheduled_at)}</p>
                <p><strong>Mode:</strong> {iv.interview_mode.replace('_', ' ')} · {iv.location_or_details}</p>
                {iv.worker_note && <p className="text-foreground"><strong>Worker note:</strong> {iv.worker_note}</p>}
              </div>
              {['scheduled', 'accepted', 'reschedule_requested'].includes(iv.status) && (
                <div className="flex flex-wrap gap-2 border-t pt-2.5">
                  <Button size="sm" variant="outline" onClick={() => updateOutcome(iv.id, 'completed')} className="text-xs">Mark Completed</Button>
                  <Button size="sm" variant="ghost" onClick={() => updateOutcome(iv.id, 'no_show')} className="text-xs">No-Show</Button>
                  <Button size="sm" variant="ghost" onClick={() => updateOutcome(iv.id, 'cancelled')} className="text-xs text-destructive">Cancel</Button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function EmployerNotifications() {
  const { orgName } = useEmployer();
  const { session } = useSession();
  const [notices, setNotices] = useState<Notice[]>([]);

  const load = () => {
    if (liveMode && session) {
      getLiveNotifications().then((n) => n && setNotices(n));
    }
  };
  useEffect(() => { load(); }, [session]);

  const unread = notices.filter((n) => !n.read).length;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader
        eyebrow={`${orgName} · employer`}
        title="Employer Notifications"
        description={`${unread} unread notifications`}
        actions={
          <Button variant="outline" size="sm" disabled={unread === 0} onClick={async () => { await markAllLiveNotificationsRead(); load(); }}>
            <CheckCheck className="mr-1.5 h-4 w-4" /> Mark all read
          </Button>
        }
      />
      {notices.length === 0 ? (
        <EmptyState icon={Bell} title="No notifications yet" body="New applications, interview responses, and moderation updates appear here." />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {notices.map((n) => (
            <li key={n.id} className={cn('flex items-start justify-between gap-3 p-4', !n.read && 'bg-primary/5')}>
              <div>
                <p className="font-semibold text-sm">{n.title}</p>
                <p className="text-xs text-muted-foreground">{n.body}</p>
                <p className="mt-1 font-mono text-[10px] text-muted-foreground">{ago(n.at)}</p>
              </div>
              {!n.read && (
                <button type="button" onClick={async () => { await markLiveNotificationRead(n.id); load(); }} className="text-xs text-primary underline">
                  Mark read
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function EmployerBilling() {
  const { orgName } = useEmployer();
  const pricingModels = [
    {
      name: 'Standard Job Posting',
      price: '\u20B999',
      unit: '/ posting',
      description: 'Single verified listing active for 30 calendar days across city search.',
      features: ['Published after moderation', 'Unlimited applicant views', '7-stage ATS tracking', 'Zero hidden commission'],
      gateStatus: 'Gated in Pre-Production',
    },
    {
      name: 'Candidate Contact Unlock',
      price: '\u20B910',
      unit: '/ unlock',
      description: 'Future consent-verified contact unlock for opted-in candidates.',
      features: ['Worker discoverability consent verified', 'Single-org unlock', 'Audited privacy boundary'],
      gateStatus: 'Gated in Pre-Production',
    },
    {
      name: 'Hub Subscription (Future)',
      price: '\u20B93,499',
      unit: '/ month + GST',
      description: 'High-volume hiring package for logistics hubs and DSP partners.',
      features: ['Up to 10 active listings', 'Priority moderation queue', 'Recruiter seats'],
      gateStatus: 'Coming in Production',
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow={`${orgName} · employer`}
        title="Billing & Pricing"
        description="Official baseline pricing. Online payments remain strictly disabled until post-staging activation."
      />
      <div className="mb-6 rounded-xl border border-dashed border-primary/30 bg-primary/5 p-4 text-xs space-y-2" role="status">
        <p className="flex items-center gap-2 font-bold text-foreground">
          <CreditCard className="h-4 w-4 text-primary" /> Pre-Production Payment Gate Active (billing_settings.enabled = false)
        </p>
        <p className="text-muted-foreground">
          Server-side pricing is fixed at <strong>₹99 per job</strong> and <strong>₹10 per candidate unlock</strong>. Payment gateway checkout remains locked until gateway activation.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {pricingModels.map((p) => (
          <div key={p.name} className="flex flex-col rounded-2xl border bg-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">{p.name}</h2>
              <span className="rounded bg-muted px-2 py-0.5 text-[10px] font-mono text-muted-foreground">{p.gateStatus}</span>
            </div>
            <p className="mt-3 font-display text-3xl font-extrabold">
              {p.price}<span className="ml-1 text-xs font-normal text-muted-foreground">{p.unit}</span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{p.description}</p>
            <ul className="mt-4 flex-1 space-y-1.5 text-xs text-muted-foreground">
              {p.features.map((f) => (
                <li key={f} className="flex items-start gap-1.5 border-b border-dashed pb-1.5">
                  <span className="text-primary font-bold">✓</span><span>{f}</span>
                </li>
              ))}
            </ul>
            <Button className="mt-5 text-xs" variant="outline" disabled>Payments Disabled in Pre-Production</Button>
          </div>
        ))}
      </div>
    </div>
  );
}

const inviteSchema = z.object({ name: z.string().trim().min(2, 'Enter a display name').max(40), role: z.enum(['Hiring Manager', 'Recruiter', 'Viewer']) });
type InviteForm = z.infer<typeof inviteSchema>;

export function EmployerTeam() {
  const { state, actions } = usePilot();
  const { orgName, isLive } = useEmployer();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const form = useForm<InviteForm>({ resolver: zodResolver(inviteSchema), defaultValues: { name: '', role: 'Recruiter' } });

  const submit = (v: InviteForm) => {
    if (isLive) {
      toast({ title: 'Multi-seat invites unavailable pre-SMTP', description: 'Single-owner workspace is active cleanly.', variant: 'destructive' });
      setOpen(false);
      return;
    }
    actions.inviteMember(v.name, v.role as TeamMember['role']);
    toast({ title: 'Invite recorded', description: `${v.name} added as ${v.role}.` });
    form.reset();
    setOpen(false);
  };

  return (
    <div className="max-w-3xl">
      <PageHeader
        eyebrow={`${orgName} · employer`}
        title="Team & Access"
        description="Manage recruiter and hiring-manager collaborators for your organization."
        actions={!isLive ? <Button onClick={() => setOpen(true)} data-testid="button-invite-member"><UserPlus className="mr-1.5 h-4 w-4" /> Invite</Button> : undefined}
      />
      {isLive ? (
        <EmptyState
          icon={Users}
          title="Single-owner organization active"
          body="Your verified employer owner membership is active. Additional team seat invites activate alongside Custom SMTP."
        />
      ) : state.team.length === 0 ? (
        <EmptyState icon={Users} title="No teammates" body="Invite a recruiter to collaborate cleanly." />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {state.team.map((m) => (
            <li key={m.id} className="flex items-center gap-3 p-4" data-testid={`row-member-${m.id}`}>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sidebar font-mono text-xs font-bold text-accent">{m.name.slice(0, 2).toUpperCase()}</span>
              <div className="flex-1"><p className="font-medium">{m.name}</p><p className="text-xs text-muted-foreground">{m.role}</p></div>
              <StatusPill status={m.status} />
              {m.role !== 'Owner' && <Button size="sm" variant="ghost" onClick={() => actions.removeMember(m.id)} aria-label={`Remove ${m.name}`}><Trash2 className="h-4 w-4" /></Button>}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Invite teammate</DialogTitle><DialogDescription>Send an organization invitation.</DialogDescription></DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(submit)} className="space-y-4">
              <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Display name</FormLabel><FormControl><Input {...field} data-testid="input-member-name" /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form.control} name="role" render={({ field }) => (
                <FormItem><FormLabel>Role</FormLabel><Select value={field.value} onValueChange={field.onChange}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent><SelectItem value="Hiring Manager">Hiring Manager</SelectItem><SelectItem value="Recruiter">Recruiter</SelectItem><SelectItem value="Viewer">Viewer</SelectItem></SelectContent></Select></FormItem>
              )} />
              <DialogFooter><Button type="submit">Record invite</Button></DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function EmployerCompanyProfile() {
  const { employer, liveOrg, orgName } = useEmployer();
  const { user, roleStatus, refreshRole } = useAuth();
  const { lang } = useI18n();
  const { toast } = useToast();
  const identity = resolveAccountIdentity({ user, roleStatus, lang });
  const [recruiterName, setRecruiterName] = useState(identity.isFallback ? '' : identity.displayName);
  const [savingName, setSavingName] = useState(false);
  const kindLabel = EMPLOYER_BUSINESS_KINDS.find((k) => k.code === employer?.kind)?.label || employer?.kind || 'Logistics Partner';

  useEffect(() => {
    if (!identity.isFallback) setRecruiterName(identity.displayName);
  }, [identity.displayName, identity.isFallback]);

  const handleSaveRecruiterName = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = recruiterName.trim();
    if (clean.length < 2) {
      toast({ title: 'Enter your full name', description: 'Recruiter display name must be at least 2 characters.', variant: 'destructive' });
      return;
    }
    setSavingName(true);
    try {
      const c = getSupabase();
      if (c) {
        const { error } = await c.auth.updateUser({ data: { full_name: clean } });
        if (error) {
          toast({ title: 'Update failed', description: error.message, variant: 'destructive' });
          return;
        }
        await refreshRole();
        toast({ title: 'Recruiter name updated', description: 'Your display name is now updated across the header and dashboard.' });
      }
    } finally {
      setSavingName(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader
        eyebrow="Employer Profile"
        title="Company & Verification Status"
        description="Recruiter identity and organization trust details displayed alongside your verified delivery listings."
      />
      <div className="rounded-2xl border bg-card p-6 space-y-4 shadow-xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Monogram name={orgName} size="lg" />
            <div className="min-w-0">
              <h2 className="text-xl font-bold truncate">{orgName}</h2>
              <p className="text-xs text-muted-foreground">{kindLabel}</p>
            </div>
          </div>
          <StatusPill status={employer?.status ?? 'unverified'} />
        </div>

        <form onSubmit={handleSaveRecruiterName} className="rounded-xl border bg-muted/25 p-4 space-y-3" data-testid="form-recruiter-display-name">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-foreground">Recruiter Display Name</p>
              <p className="text-[11px] text-muted-foreground">Shown in the account header, dropdown, and hiring overview.</p>
            </div>
            {user?.email && <span className="text-[11px] text-muted-foreground">Account email: {user.email}</span>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={recruiterName}
              onChange={(e) => setRecruiterName(e.target.value)}
              placeholder="e.g. Anand Sharma"
              className="h-9 max-w-xs text-sm"
              data-testid="input-recruiter-name"
            />
            <Button type="submit" size="sm" disabled={savingName || recruiterName.trim().length < 2} data-testid="button-save-recruiter-name">
              {savingName ? 'Saving…' : 'Save Name'}
            </Button>
          </div>
        </form>
        <div className="rounded-xl bg-muted/40 p-4 text-xs space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
            <div>
              <strong>Recruiter Mobile Verification:</strong>{' '}
              {roleStatus.phoneVerified ? (
                <span className="inline-flex items-center gap-1 font-semibold text-signal">
                  <ShieldCheck className="h-3.5 w-3.5" /> {roleStatus.verifiedPhoneMasked || 'Verified via OTP'}
                </span>
              ) : (
                <span className="font-semibold text-amber-800">Not verified yet</span>
              )}
            </div>
            <Link
              href={roleStatus.phoneVerified ? '/verify-mobile?change=1&next=%2Femployer%2Fcompany' : '/verify-mobile?next=%2Femployer%2Fcompany'}
              className="text-xs font-semibold text-primary underline"
              data-testid="link-employer-mobile-verify"
            >
              {roleStatus.phoneVerified ? 'Change number' : 'Verify mobile now'}
            </Link>
          </div>
          <p><strong>Organization ID:</strong> <span className="font-mono">{liveOrg?.id || employer?.id || 'Not registered'}</span></p>
          <p><strong>Organization KYC / KYB Verification:</strong> Admin Trust &amp; Safety verifies employer entities separately from recruiter mobile verification before jobs go public.</p>
          <p className="flex items-center gap-1.5 text-signal font-medium pt-1">
            <ShieldCheck className="h-4 w-4" /> Bound by FleetWala Zero Registration Fee compliance.
          </p>
        </div>
      </div>
    </div>
  );
}

export function EmployerMessages() {
  const { orgName, isLive } = useEmployer();
  const { session } = useSession();
  const { roleStatus } = useAuth();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const recruiterMobileMissing = isLive && !roleStatus.isAdmin && !roleStatus.phoneVerified;
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeId, setActiveId] = useState('');
  const [search, setSearch] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const loadConversations = async () => {
    if (liveMode && session) {
      const list = await getLiveConversations();
      if (list) {
        setThreads(list);
        if (list.length > 0 && !activeId) setActiveId(list[0].id);
      }
    }
  };

  useEffect(() => {
    loadConversations();
    const timer = setInterval(loadConversations, 5000);
    return () => clearInterval(timer);
  }, [session]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter((t) => `${t.participant} ${t.job_title ?? ''}`.toLowerCase().includes(q));
  }, [threads, search]);

  const activeThread = filteredThreads.find((t) => t.id === activeId) || filteredThreads[0];
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [activeThread?.messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recruiterMobileMissing) {
      toast({ title: 'Mobile verification required', description: 'Verify your +91 recruiter mobile number before sending messages.' });
      navigate('/verify-mobile?next=%2Femployer%2Fmessages');
      return;
    }
    const body = text.trim();
    if (!body || !activeThread || sending) return;
    setSending(true);
    try {
      const res = await sendLiveMessage(activeThread.id, body.slice(0, 4000));
      if (!res.ok) toast({ title: 'Message failed', description: res.error, variant: 'destructive' });
      else {
        setText('');
        await loadConversations();
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      {recruiterMobileMissing && <RecruiterMobileRequiredBanner returnPath="/employer/messages" />}
      <PageHeader eyebrow={orgName} title="Messages" description="Direct communication with shortlisted and invited candidates. Phone numbers stay masked until authorized unlock." />
      {threads.length === 0 ? (
        <EmptyState icon={MessageSquare} title="No conversations yet" body="Shortlist an applicant or send an invitation to open a direct hiring thread." />
      ) : (
        <div className="grid overflow-hidden rounded-2xl border bg-card md:h-[600px] md:grid-cols-[300px_1fr]">
          <div className="border-b md:border-b-0 md:border-r flex flex-col">
            <div className="p-2.5 border-b">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search threads..." className="h-8 pl-8 text-xs" />
              </div>
            </div>
            <ul className="overflow-y-auto flex-1">
              {filteredThreads.map((t) => {
                const last = t.messages[t.messages.length - 1];
                return (
                  <li key={t.id}>
                    <button
                      onClick={() => setActiveId(t.id)}
                      className={cn('flex w-full gap-3 p-3.5 text-left transition-colors border-b last:border-b-0', t.id === activeThread?.id ? 'bg-primary/8 font-medium' : 'hover:bg-muted')}
                      data-testid={`button-thread-${t.id}`}
                    >
                      <Monogram name={t.participant} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-1">
                          <span className="truncate text-xs font-semibold">{t.participant}</span>
                          {last?.at && <span className="text-[10px] text-muted-foreground whitespace-nowrap">{istStamp(last.at)}</span>}
                        </span>
                        {t.job_title && <span className="block truncate text-[11px] text-primary font-medium">{t.job_title}</span>}
                        <span className="block truncate text-[11px] text-muted-foreground mt-0.5">{last?.text || 'Conversation opened'}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {activeThread ? (
            <div className="flex min-h-[440px] flex-col">
              <div className="border-b px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm">{activeThread.participant}</p>
                  <p className="text-xs text-muted-foreground">{activeThread.job_title ? `${activeThread.job_title} · ` : ''}In-app chat · phone stays protected</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled
                  title="Direct Call/WhatsApp contact requires consent-verified unlock after billing launch."
                  className="text-xs"
                >
                  <PhoneOff className="mr-1.5 h-3.5 w-3.5" /> Call / WhatsApp Locked
                </Button>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
                {activeThread.messages.map((m) => (
                  <div key={m.id} className={cn('flex', m.from === 'me' && 'justify-end')}>
                    <div className={cn('max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-xs', m.from === 'me' ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm bg-muted text-foreground')}>
                      {m.text}
                      <span className={cn('mt-1 block font-mono text-[10px]', m.from === 'me' ? 'text-primary-foreground/70' : 'text-muted-foreground')}>{istStamp(m.at)}</span>
                    </div>
                  </div>
                ))}
                <div ref={endRef} />
              </div>
              {recruiterMobileMissing && (
                <div className="border-t bg-amber-500/10 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-amber-900">Verify your +91 recruiter mobile number before replying to candidates.</span>
                  <Link href="/verify-mobile?next=%2Femployer%2Fmessages" className="font-semibold text-primary underline">Verify Mobile</Link>
                </div>
              )}
              <form onSubmit={handleSend} className="border-t p-3 flex gap-2 items-center bg-card">
                <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message to candidate..." className="flex-1" maxLength={4000} disabled={sending} data-testid="input-employer-message" />
                <Button type="submit" disabled={!text.trim() || sending} data-testid="button-employer-send"><Send className="h-4 w-4" /><span className="sr-only">Send</span></Button>
              </form>
            </div>
          ) : (
            <div className="flex items-center justify-center p-8 text-muted-foreground text-sm">Select a conversation to view messages.</div>
          )}
        </div>
      )}
    </div>
  );
}
