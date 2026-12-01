import { useEffect, useMemo, useState, useRef } from 'react';
import { Link } from 'wouter';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Briefcase, CreditCard, Lock, Pencil, Plus, Send, Trash2, UserPlus, Users, UsersRound, Pause, Play, XCircle, ListChecks, Loader2, AlertCircle, MessageSquare, Mail, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { EmptyState, Monogram, PageHeader, SampleTag, Stat, StatusPill } from '@/components/common';
import { CATEGORIES, CITIES, CITY_NAMES, EXPERIENCE, PILOT_EMPLOYER_ID, SHIFTS, VEHICLES } from '@/lib/fixtures';
import { usePilot, type JobInput } from '@/lib/store';
import { ago, istDate, istStamp, salaryRange } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { AppStatus, Candidate, Job, JobCategory, JobStatus, TeamMember, Thread } from '@/lib/types';
import { liveMode, useSession } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import {
  discoverLiveCandidates, getLiveEmployerOrg, createLiveJobDraft,
  updateLiveJobDraft, submitLiveJobDraft, getLiveEmployerJobs, getLiveEmployerApplicants,
  setLiveApplicationStatus, type LiveApplicant, createLiveCandidateInvitation,
  createLiveApplicationInvitation, updateLiveEmployerJobState, getLiveConversations,
  sendLiveMessage
} from '@/lib/repo';

function useEmployer() {
  const p = usePilot();
  const { session } = useSession();
  const { roleStatus } = useAuth();
  const [liveOrg, setLiveOrg] = useState<{ id: string; legal_name: string; employer_type: string; verification_state: string; role?: string } | null>(null);
  const [liveJobs, setLiveJobs] = useState<Job[] | null>(null);
  const [liveApplicants, setLiveApplicants] = useState<LiveApplicant[] | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshLive = () => {
    if (liveMode && session) {
      setLoading(true);
      getLiveEmployerOrg().then((org) => {
        setLiveOrg(org);
        if (org) {
          Promise.all([
            getLiveEmployerJobs(org.id),
            getLiveEmployerApplicants(org.id),
          ]).then(([j, a]) => {
            setLiveJobs(j ?? []);
            setLiveApplicants(a ?? []);
            setLoading(false);
          }).catch((err) => {
            console.warn('[useEmployer] jobs/applicants fetch error:', err);
            setLoading(false);
          });
        } else {
          setLiveJobs([]);
          setLiveApplicants([]);
          setLoading(false);
        }
      }).catch((err) => {
        console.warn('[useEmployer] getLiveEmployerOrg error:', err);
        setLoading(false);
      });
    } else {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshLive();
  }, [session]);

  if (liveMode && session) {
    const orgName = liveOrg?.legal_name || roleStatus?.employerOrg?.legal_name || 'My Organization';
    const orgStatus = (liveOrg?.verification_state === 'verified' ? 'verified' : liveOrg?.verification_state === 'suspended' ? 'suspended' : 'unverified') as any;
    return {
      ...p,
      jobs: liveJobs ?? [],
      apps: liveApplicants ?? [],
      employer: liveOrg ? { id: liveOrg.id, name: orgName, city: 'India', kind: liveOrg.employer_type, status: orgStatus, joined: '' } : undefined,
      liveOrg,
      orgName,
      isLive: true,
      loading,
      refreshLive,
    };
  }

  const jobs = p.state.jobs.filter((j) => j.employer_id === PILOT_EMPLOYER_ID);
  const jobIds = new Set(jobs.map((j) => j.id));
  const apps = p.state.applications.filter((a) => jobIds.has(a.job_id));
  const employer = p.state.employers.find((e) => e.id === PILOT_EMPLOYER_ID);
  return { ...p, jobs, apps, employer, liveOrg: null, orgName: roleStatus?.employerOrg?.legal_name || 'My Organization', isLive: false, loading: false, refreshLive: () => {} };
}

export function EmployerOverview() {
  const { jobs, apps, employer, liveOrg, orgName, isLive, loading } = useEmployer();
  const by = (s: string) => apps.filter((a) => a.status === s).length;
  const funnel: [string, number][] = [
    ['Applied', apps.length],
    ['Viewed', apps.filter((a) => a.history.some((h) => h.status === 'viewed')).length],
    ['Shortlisted', apps.filter((a) => a.history.some((h) => h.status === 'shortlisted')).length],
    ['Hired', by('hired')]
  ];
  const max = Math.max(1, funnel[0][1]);
  return (
    <div>
      {isLive && !loading && !liveOrg && (
        <div className="mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive" role="alert">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-sm">Employer profile required</p>
              <p className="mt-0.5 text-muted-foreground">Complete your employer workspace setup to manage listings, create jobs, and review applicants.</p>
            </div>
          </div>
          <Link href="/onboarding/employer" className="inline-flex h-8 items-center rounded-md bg-destructive px-3 font-medium text-destructive-foreground hover:bg-destructive/90" data-testid="link-complete-employer-onboarding">
            Complete Setup
          </Link>
        </div>
      )}
      <PageHeader eyebrow={`${orgName} · employer`} title="Hiring overview"
        description={<span className="inline-flex items-center gap-2">Verification: <StatusPill status={employer?.status ?? 'unverified'} /></span>}
        actions={<Link href="/employer/jobs" className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" data-testid="link-post-job"><Plus className="h-4 w-4" />Post a job</Link>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Live jobs" value={jobs.filter((j) => j.status === 'approved').length} hint={`${jobs.filter((j) => j.status === 'pending').length} awaiting review`} testId="stat-live-jobs" />
        <Stat label="New applicants" value={by('applied')} hint="Not yet viewed" />
        <Stat label="Shortlisted" value={by('shortlisted')} />
        <Stat label="Hired" value={by('hired')} hint={isLive ? "Live" : "Confirmed"} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="font-bold">Applicant funnel</h2>
          <div className="mt-4 space-y-3">
            {funnel.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[90px_1fr_32px] items-center gap-3 text-sm">
                <span className="text-muted-foreground">{k}</span>
                <div className="h-6 overflow-hidden rounded bg-muted"><div className="h-full origin-left bg-primary transition-transform duration-700" style={{ transform: `scaleX(${v / max})` }} /></div>
                <span className="text-right font-mono font-bold">{v}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="rounded-2xl border bg-card p-5">
          <h2 className="font-bold">Latest applicants</h2>
          <ul className="mt-3 divide-y text-sm">
            {[...apps].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at)).slice(0, 5).map((a) => (
              <li key={a.id} className="flex items-center justify-between py-2.5">
                <span>
                  <span className="font-mono font-semibold">
                    {'candidate_code' in a ? (a as any).candidate_code : (a.candidate_id === 'me' ? 'Worker' : a.candidate_id.toUpperCase())}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {'job_title' in a ? (a as any).job_title : jobs.find((j) => j.id === a.job_id)?.title}
                  </span>
                </span>
                <StatusPill status={a.status} />
              </li>
            ))}
            {apps.length === 0 && <li className="py-4 text-center text-xs text-muted-foreground">No applicants yet.</li>}
          </ul>
          <Link href="/employer/applicants" className="mt-3 inline-block text-sm font-medium text-primary underline">Review all</Link>
        </section>
      </div>
    </div>
  );
}

const jobSchema = z.object({
  title: z.string().trim().min(4, 'Title is too short').max(60),
  category: z.enum(['Delivery', 'Pickup-Drop', 'Warehouse', 'Hub']),
  city: z.string().min(1),
  area: z.string().min(1, 'Choose an area'),
  min_salary: z.string().regex(/^\d{4,6}$/, 'Monthly amount in rupees'),
  max_salary: z.string().regex(/^\d{4,6}$/, 'Monthly amount in rupees'),
  shift: z.string().min(1),
  vehicle: z.string().min(1),
  experience: z.string().min(1),
  openings: z.string().regex(/^\d{1,3}$/, 'Number of openings'),
  expires_at: z.string().min(1, 'Pick a closing date'),
  fuel_allowance: z.boolean(),
  licence_required: z.boolean(),
  description: z.string().trim().min(10, 'Describe the work in at least 10 characters').max(1200)
    .refine((v) => !/(deposit|registration fee|pay to join)/i.test(v), 'Listings cannot ask workers for money'),
}).refine((v) => Number(v.max_salary) >= Number(v.min_salary), { path: ['max_salary'], message: 'Must be at least the minimum' });
type JobForm = z.infer<typeof jobSchema>;

const toForm = (j?: Job): JobForm => ({
  title: j?.title ?? '', category: (j?.category && ['Delivery', 'Pickup-Drop', 'Warehouse', 'Hub'].includes(j.category) ? j.category : 'Delivery') as 'Delivery' | 'Pickup-Drop' | 'Warehouse' | 'Hub', city: j?.city ?? 'Bengaluru', area: j?.area ?? '',
  min_salary: j ? String(j.min_salary) : '', max_salary: j ? String(j.max_salary) : '', shift: j?.shift ?? SHIFTS[1],
  vehicle: j?.vehicle ?? VEHICLES[0], experience: j?.experience ?? EXPERIENCE[0], openings: j ? String(j.openings) : '1',
  expires_at: (j?.expires_at ?? new Date(Date.now() + 21 * 86400000).toISOString()).slice(0, 10),
  fuel_allowance: j?.fuel_allowance ?? false, licence_required: j?.licence_required ?? false, description: j?.description ?? '',
});

function JobDialog({ open, onOpenChange, job, orgId, orgName, onSuccess }: { open: boolean; onOpenChange: (o: boolean) => void; job?: Job; orgId?: string; orgName?: string; onSuccess?: () => void }) {
  const { actions } = usePilot();
  const { session } = useSession();
  const { toast } = useToast();
  const form = useForm<JobForm>({ resolver: zodResolver(jobSchema), values: toForm(job) });
  const city = form.watch('city');
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const save = async (v: JobForm, submit: boolean) => {
    const input: JobInput = {
      ...v, category: v.category as JobCategory, min_salary: Number(v.min_salary), max_salary: Number(v.max_salary),
      openings: Number(v.openings), expires_at: new Date(`${v.expires_at}T23:59:00+05:30`).toISOString(),
    };

    if (liveMode && session) {
      if (submit) setIsSubmitting(true);
      else setIsSavingDraft(true);

      try {
        let activeJobId = job?.id;

        if (activeJobId) {
          // Updating existing draft
          const updRes = await updateLiveJobDraft(activeJobId, input);
          if (!updRes.ok) {
            toast({
              title: 'Failed to update draft',
              description: updRes.error,
              variant: 'destructive',
            });
            return;
          }
        } else {
          // Creating brand new draft
          const org = await getLiveEmployerOrg();
          const targetOrgId = org?.id || orgId;
          if (!targetOrgId) {
            toast({
              title: 'Employer profile required',
              description: 'Please complete employer onboarding first.',
              variant: 'destructive',
            });
            return;
          }

          const res = await createLiveJobDraft(input, targetOrgId);
          if (!res.ok || !res.data) {
            toast({
              title: 'Failed to save job',
              description: res.error || 'Could not create job listing.',
              variant: 'destructive',
            });
            return;
          }
          activeJobId = res.data.jobId;
        }

        if (submit) {
          const subRes = await submitLiveJobDraft(activeJobId);
          if (!subRes.ok) {
            toast({
              title: 'Submission failed',
              description: `Draft saved, but review submission note: ${subRes.error}`,
              variant: 'destructive',
            });
            return;
          } else {
            toast({
              title: 'Submitted for review',
              description: 'Sent to admin moderation queue.',
            });
          }
        } else {
          toast({
            title: job?.id ? 'Draft updated' : 'Draft saved',
            description: v.title,
          });
        }

        onOpenChange(false);
        if (onSuccess) onSuccess();
      } catch (err: any) {
        toast({
          title: 'Operation error',
          description: err?.message || 'Failed to complete job request.',
          variant: 'destructive',
        });
      } finally {
        setIsSavingDraft(false);
        setIsSubmitting(false);
      }
    } else {
      const companyName = orgName || job?.company || 'My Organization';
      const id = actions.saveJob(input, PILOT_EMPLOYER_ID, companyName, job?.id);
      if (submit) actions.setJobStatus(id, 'pending', companyName);
      toast({
        title: submit ? 'Submitted for review' : 'Draft saved',
        description: submit ? 'An administrator will review it in the moderation queue.' : v.title,
      });
      onOpenChange(false);
      if (onSuccess) onSuccess();
    }
  };

  const sel = (name: 'category' | 'city' | 'area' | 'shift' | 'vehicle' | 'experience', label: string, options: readonly string[]) => (
    <FormField control={form.control} name={name} render={({ field }) => (
      <FormItem><FormLabel>{label}</FormLabel>
        <Select value={field.value} onValueChange={(v) => { field.onChange(v); if (name === 'city') form.setValue('area', ''); }}>
          <FormControl><SelectTrigger data-testid={`select-job-${name}`}><SelectValue placeholder="Choose" /></SelectTrigger></FormControl>
          <SelectContent>{options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
        </Select><FormMessage /></FormItem>)} />
  );
  const txt = (name: 'title' | 'min_salary' | 'max_salary' | 'openings' | 'expires_at', label: string, type = 'text') => (
    <FormField control={form.control} name={name} render={({ field }) => (
      <FormItem><FormLabel>{label}</FormLabel><FormControl><Input type={type} inputMode={type === 'text' && name !== 'title' ? 'numeric' : undefined} {...field} data-testid={`input-job-${name}`} /></FormControl><FormMessage /></FormItem>)} />
  );

  const onFormError = (errors: any) => {
    const messages = Object.values(errors).map((e: any) => e?.message).filter(Boolean);
    const primary = messages[0] || 'Please complete all required fields correctly.';
    toast({
      title: 'Validation required',
      description: String(primary),
      variant: 'destructive',
    });
  };

  const descValue = form.watch('description') || '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{job ? 'Edit job listing' : 'New job listing'}</DialogTitle>
          <DialogDescription>
            Drafts are saved immediately. Submitting sends the listing to the administrative review queue.
          </DialogDescription>
        </DialogHeader>

        {Object.keys(form.formState.errors).length > 0 && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Please resolve the form validation errors highlighted below before saving.</span>
          </div>
        )}

        <Form {...form}>
          <form className="space-y-6" onSubmit={(e) => e.preventDefault()}>
            {/* Section 1: Basic Information */}
            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">1. Role & Location</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">{txt('title', 'Job title')}</div>
                {sel('category', 'Category', CATEGORIES)}
                {sel('city', 'City', CITY_NAMES)}
                <div className="sm:col-span-2">{sel('area', 'Area in ' + city, CITIES[city] ?? [])}</div>
              </div>
            </div>

            {/* Section 2: Shift & Requirements */}
            <div className="space-y-3 border-t pt-4">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">2. Requirements & Shifts</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                {sel('shift', 'Shift', SHIFTS)}
                {txt('openings', 'Openings')}
                {sel('vehicle', 'Required vehicle', VEHICLES)}
                {sel('experience', 'Experience', EXPERIENCE)}
                {(['fuel_allowance', 'licence_required'] as const).map((n) => (
                  <FormField key={n} control={form.control} name={n} render={({ field }) => (
                    <FormItem className="flex items-center justify-between rounded-lg border p-3">
                      <FormLabel>{n === 'fuel_allowance' ? 'Fuel allowance' : 'Driving licence required'}</FormLabel>
                      <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} data-testid={`switch-job-${n}`} /></FormControl>
                    </FormItem>)} />
                ))}
              </div>
            </div>

            {/* Section 3: Compensation & Closing Date */}
            <div className="space-y-3 border-t pt-4">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">3. Compensation & Timeline</h4>
              <div className="grid gap-3 sm:grid-cols-3">
                {txt('min_salary', 'Min pay (₹/mo)')}
                {txt('max_salary', 'Max pay (₹/mo)')}
                {txt('expires_at', 'Listing closes', 'date')}
              </div>
            </div>

            {/* Section 4: Description */}
            <div className="space-y-3 border-t pt-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">4. Role Description</h4>
                <span className={cn('text-xs font-mono', descValue.length < 10 ? 'text-destructive' : 'text-muted-foreground')}>
                  {descValue.length} / 10 min chars
                </span>
              </div>
              <FormField control={form.control} name="description" render={({ field }) => (
                <FormItem>
                  <FormControl>
                    <Textarea rows={4} placeholder="Describe daily routes, delivery volume, shift expectations, and payout terms..." {...field} data-testid="input-job-description" />
                  </FormControl>
                  <FormMessage />
                </FormItem>)} />
            </div>
          </form>
        </Form>
        <DialogFooter className="gap-2 pt-2 border-t">
          <Button
            variant="outline"
            disabled={isSavingDraft || isSubmitting}
            onClick={form.handleSubmit((v) => save(v, false), onFormError)}
            data-testid="button-save-draft"
          >
            {isSavingDraft ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                Saving draft...
              </>
            ) : (
              'Save draft'
            )}
          </Button>
          <Button
            disabled={isSavingDraft || isSubmitting}
            onClick={form.handleSubmit((v) => save(v, true), onFormError)}
            data-testid="button-submit-job"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                Submitting...
              </>
            ) : (
              <>
                <Send className="mr-1.5 h-4 w-4" />
                Submit for review
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const STATUS_TABS: (JobStatus | 'all')[] = ['all', 'draft', 'pending', 'approved', 'paused', 'closed'];

export function EmployerJobs() {
  const { jobs, apps, actions, employer, liveOrg, orgName, isLive, loading, refreshLive } = useEmployer();
  const { toast } = useToast();
  const [filter, setFilter] = useState<JobStatus | 'all'>('all');
  const [editing, setEditing] = useState<Job | undefined>();
  const [open, setOpen] = useState(false);
  const list = jobs.filter((j) => filter === 'all' || j.status === filter);
  
  const handleNewJobClick = () => {
    if (isLive && !liveOrg) {
      toast({
        title: 'Employer profile required',
        description: 'Please complete employer onboarding first.',
        variant: 'destructive',
      });
      return;
    }
    setEditing(undefined);
    setOpen(true);
  };

  const act = async (j: Job, s: JobStatus, msg: string) => {
    if (isLive) {
      if (s === 'pending') {
        const res = await submitLiveJobDraft(j.id);
        if (!res.ok) {
          toast({ title: 'Submission failed', description: res.error, variant: 'destructive' });
          return;
        }
      } else if (s === 'paused') {
        const res = await updateLiveEmployerJobState(j.id, 'pause');
        if (!res.ok) {
          toast({ title: 'Pause failed', description: res.error, variant: 'destructive' });
          return;
        }
      } else if (s === 'approved') {
        const res = await updateLiveEmployerJobState(j.id, 'resume');
        if (!res.ok) {
          toast({ title: 'Resume failed', description: res.error, variant: 'destructive' });
          return;
        }
      } else if (s === 'closed') {
        const res = await updateLiveEmployerJobState(j.id, 'close');
        if (!res.ok) {
          toast({ title: 'Close failed', description: res.error, variant: 'destructive' });
          return;
        }
      }
      await refreshLive();
      toast({ title: msg, description: j.title });
      return;
    }
    actions.setJobStatus(j.id, s, orgName);
    toast({ title: msg, description: j.title });
  };

  return (
    <div>
      {isLive && !loading && !liveOrg && (
        <div className="mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive" role="alert">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-sm">Employer profile required</p>
              <p className="mt-0.5 text-muted-foreground">Complete your employer workspace setup to manage listings, create jobs, and review applicants.</p>
            </div>
          </div>
          <Link href="/onboarding/employer" className="inline-flex h-8 items-center rounded-md bg-destructive px-3 font-medium text-destructive-foreground hover:bg-destructive/90" data-testid="link-complete-employer-onboarding-jobs">
            Complete Setup
          </Link>
        </div>
      )}
      <PageHeader eyebrow={orgName} title="Jobs" description="Drafts stay private. Submitted jobs go live only after admin approval."
        actions={<Button onClick={handleNewJobClick} data-testid="button-new-job"><Plus className="mr-1.5 h-4 w-4" />New job</Button>} />
      <div className="scrollbar-none mb-4 flex gap-1 overflow-x-auto">
        {STATUS_TABS.map((s) => (
          <button key={s} onClick={() => setFilter(s)} className={cn('shrink-0 rounded-full border px-3 py-1 text-sm capitalize', filter === s ? 'border-foreground bg-foreground text-background' : 'bg-card hover:bg-muted')} data-testid={`filter-job-${s}`}>
            {s} <span className="font-mono text-xs opacity-60">{s === 'all' ? jobs.length : jobs.filter((j) => j.status === s).length}</span>
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <EmptyState icon={Briefcase} title="No jobs here" body="Create a draft, then submit it for review when ready." action={<Button onClick={handleNewJobClick}>New job</Button>} />
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader><TableRow><TableHead>Job</TableHead><TableHead className="hidden md:table-cell">Pay</TableHead><TableHead>Status</TableHead><TableHead className="hidden lg:table-cell">Applicants</TableHead><TableHead className="hidden lg:table-cell">Closes</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
            <TableBody>
              {list.map((j) => (
                <TableRow key={j.id} data-testid={`row-job-${j.id}`}>
                  <TableCell><p className="font-semibold">{j.title}</p><p className="text-xs text-muted-foreground">{j.area}, {j.city} · {j.category}</p>
                    {j.moderation_note && <p className="mt-1 text-xs text-chart-4">{j.moderation_note}</p>}</TableCell>
                  <TableCell className="hidden font-mono text-xs md:table-cell">{salaryRange(j)}</TableCell>
                  <TableCell><StatusPill status={j.status} testId={`status-job-${j.id}`} /></TableCell>
                  <TableCell className="hidden font-mono lg:table-cell">{apps.filter((a) => a.job_id === j.id).length}</TableCell>
                  <TableCell className="hidden text-xs lg:table-cell">{istDate(j.expires_at)}</TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {j.status === 'draft' && <>
                        <Button size="sm" variant="ghost" onClick={() => { setEditing(j); setOpen(true); }} aria-label="Edit" data-testid={`button-edit-${j.id}`}><Pencil className="h-4 w-4" /></Button>
                        <Button size="sm" onClick={() => act(j, 'pending', 'Submitted for review')} data-testid={`button-submit-${j.id}`}>Submit</Button>
                        {!isLive && (
                          <AlertDialog>
                            <AlertDialogTrigger asChild><Button size="sm" variant="ghost" aria-label="Delete draft" data-testid={`button-delete-${j.id}`}><Trash2 className="h-4 w-4 text-destructive" /></Button></AlertDialogTrigger>
                            <AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Delete this draft?</AlertDialogTitle><AlertDialogDescription>{j.title} will be removed.</AlertDialogDescription></AlertDialogHeader>
                              <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={() => actions.deleteJob(j.id)} data-testid="button-confirm-delete">Delete</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
                          </AlertDialog>
                        )}
                      </>}
                      {j.status === 'pending' && !isLive && <Button size="sm" variant="outline" onClick={() => act(j, 'draft', 'Moved back to draft')} data-testid={`button-recall-${j.id}`}>Recall</Button>}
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
      )}
      <JobDialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) refreshLive(); }} job={editing} orgId={employer?.id} orgName={orgName} onSuccess={refreshLive} />
    </div>
  );
}

const NEXT: Record<AppStatus, AppStatus[]> = {
  applied: ['viewed', 'shortlisted', 'interview_scheduled', 'selected', 'rejected'],
  viewed: ['shortlisted', 'interview_scheduled', 'selected', 'rejected'],
  shortlisted: ['interview_scheduled', 'selected', 'hired', 'rejected'],
  interview_scheduled: ['selected', 'hired', 'rejected'],
  selected: ['hired', 'joined', 'rejected'],
  hired: ['joined'],
  joined: [],
  rejected: [],
  withdrawn: [],
};

export function EmployerApplicants() {
  const { jobs, apps, state, actions, orgName, isLive, refreshLive } = useEmployer();
  const { toast } = useToast();
  const [jobFilter, setJobFilter] = useState('all');
  const [inviteApp, setInviteApp] = useState<{ id: string; label: string; jobTitle: string } | null>(null);
  const list = apps.filter((a) => jobFilter === 'all' || a.job_id === jobFilter).sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));

  const handleStatusChange = async (appId: string, status: AppStatus, label: string) => {
    if (isLive) {
      const res = await setLiveApplicationStatus(appId, status);
      if (!res.ok) {
        toast({ title: 'Failed to update status', description: res.error, variant: 'destructive' });
        return;
      }
      refreshLive();
      toast({ title: `Marked ${status}`, description: label });
      return;
    }
    actions.setAppStatus(appId, status);
    toast({ title: `Marked ${status}`, description: label });
  };

  return (
    <div>
      <PageHeader eyebrow={orgName} title="Applicants" description="Anonymous until hire. Contact details are never shown without verification."
        actions={<Select value={jobFilter} onValueChange={setJobFilter}><SelectTrigger className="w-60" data-testid="select-applicant-job"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">All jobs</SelectItem>{jobs.map((j) => <SelectItem key={j.id} value={j.id}>{j.title}</SelectItem>)}</SelectContent></Select>} />
      {list.length === 0 ? <EmptyState icon={ListChecks} title="No applicants yet" body="Applicants appear once a job is approved and workers apply." /> : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader><TableRow><TableHead>Candidate</TableHead><TableHead className="hidden md:table-cell">Job</TableHead><TableHead className="hidden md:table-cell">Applied</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
            <TableBody>
              {list.map((a) => {
                const isLiveApp = 'candidate_code' in a;
                const label = isLiveApp ? (a as any).candidate_code : (state.candidates.find((x) => x.id === a.candidate_id)?.code || 'FW-APPLICANT');
                const detail = isLiveApp
                  ? (a as any).worker_summary
                  : (state.candidates.find((x) => x.id === a.candidate_id)
                      ? `${state.candidates.find((x) => x.id === a.candidate_id)?.area} · ${state.candidates.find((x) => x.id === a.candidate_id)?.experience} · ${state.candidates.find((x) => x.id === a.candidate_id)?.vehicle}`
                      : `${state.profile.first_name} · ${state.profile.area} · ${state.profile.experience} · ${state.profile.vehicle}`);
                const jobTitle = isLiveApp ? (a as any).job_title : (jobs.find((j) => j.id === a.job_id)?.title || 'Logistics Role');

                return (
                  <TableRow key={a.id} data-testid={`row-applicant-${a.id}`}>
                    <TableCell><p className="font-mono font-bold">{label}</p><p className="text-xs text-muted-foreground">{detail}</p></TableCell>
                    <TableCell className="hidden text-sm md:table-cell">{jobTitle}</TableCell>
                    <TableCell className="hidden text-xs md:table-cell">{ago(a.created_at)}</TableCell>
                    <TableCell><StatusPill status={a.status} testId={`status-applicant-${a.id}`} /></TableCell>
                    <TableCell><div className="flex justify-end items-center gap-1">
                      {(a.status === 'applied' || a.status === 'viewed') && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setInviteApp({ id: a.id, label, jobTitle })}
                          data-testid={`button-invite-app-${a.id}`}
                          title="Send hiring invitation"
                        >
                          <Mail className="mr-1 h-3.5 w-3.5" />
                          Invite
                        </Button>
                      )}
                      {(a.status === 'shortlisted' || a.status === 'hired') && (
                        <Link href="/employer/messages">
                          <Button
                            size="sm"
                            variant="secondary"
                            data-testid={`button-chat-app-${a.id}`}
                          >
                            <MessageSquare className="mr-1 h-3.5 w-3.5" />
                            Chat
                          </Button>
                        </Link>
                      )}
                      {NEXT[a.status].length === 0 ? <span className="text-xs text-muted-foreground ml-1">Final</span> : NEXT[a.status].map((s) => (
                        <Button key={s} size="sm" variant={s === 'rejected' ? 'ghost' : 'outline'} className="capitalize" onClick={() => handleStatusChange(a.id, s, label)} data-testid={`button-${s}-${a.id}`}>{s === 'viewed' ? 'Mark viewed' : s === 'rejected' ? 'Reject' : s}</Button>
                      ))}
                    </div></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <InviteApplicantDialog
        app={inviteApp}
        open={Boolean(inviteApp)}
        onOpenChange={(o) => { if (!o) setInviteApp(null); }}
        onSuccess={() => { refreshLive(); }}
      />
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
  const [message, setMessage] = useState('Hi, we reviewed your application on FleetWala and would like to invite you to discuss our active logistics opening.');
  const [sending, setSending] = useState(false);

  if (!app) return null;

  const handleSend = async () => {
    setSending(true);
    try {
      const res = await createLiveApplicationInvitation(app.id, message.trim());
      if (!res.ok) {
        toast({
          title: 'Invitation failed',
          description: res.error || 'Could not send invitation.',
          variant: 'destructive',
        });
        setSending(false);
        return;
      }
      toast({
        title: 'Invitation sent',
        description: `Candidate ${app.label} has been invited to discuss ${app.jobTitle}.`,
      });
      onOpenChange(false);
      onSuccess?.();
    } catch (err: any) {
      toast({
        title: 'Error sending invitation',
        description: err.message,
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send Hiring Invitation</DialogTitle>
          <DialogDescription>
            Invite candidate {app.label} for "{app.jobTitle}".
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-2">
            <Label htmlFor="inv-app-note">Invitation Message (Optional)</Label>
            <Textarea
              id="inv-app-note"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Add details about interview shift, timings, or warehouse location..."
              className="min-h-[100px] text-sm"
              maxLength={1000}
            />
            <p className="text-[11px] text-muted-foreground text-right">{message.length} / 1000</p>
          </div>
          <div className="rounded-lg bg-plate/20 p-3 text-xs text-muted-foreground">
            Once accepted by the worker, direct in-app chat is immediately activated in your Messages tab.
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={sending}>
            Cancel
          </Button>
          <Button onClick={handleSend} disabled={sending} data-testid="button-confirm-app-invite">
            {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Send Invitation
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
  onSuccess,
}: {
  candidate: Candidate | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  jobs: Job[];
  onSuccess?: () => void;
}) {
  const { toast } = useToast();
  const [selectedJobId, setSelectedJobId] = useState<string>('general');
  const [message, setMessage] = useState('Hi, we reviewed your profile on FleetWala and would like to invite you to discuss our active logistics opening.');
  const [sending, setSending] = useState(false);

  if (!candidate) return null;

  const handleSend = async () => {
    setSending(true);
    try {
      const jobId = selectedJobId === 'general' ? null : selectedJobId;
      const res = await createLiveCandidateInvitation(candidate.id, jobId, message.trim());
      if (!res.ok) {
        toast({
          title: 'Invitation failed',
          description: res.error || 'Could not send invitation.',
          variant: 'destructive',
        });
        setSending(false);
        return;
      }
      toast({
        title: 'Invitation sent',
        description: `Candidate ${candidate.code} has been invited.`,
      });
      onOpenChange(false);
      if (onSuccess) onSuccess();
    } catch (err: any) {
      toast({
        title: 'Error',
        description: err?.message || 'Failed to send invitation.',
        variant: 'destructive',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Invite Candidate</DialogTitle>
          <DialogDescription>
            Send an in-app hiring invitation to candidate <strong>{candidate.code}</strong>.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1">
            <div className="flex justify-between font-medium">
              <span>Candidate: {candidate.code}</span>
              <span className="text-primary font-semibold">{candidate.area}</span>
            </div>
            <p className="text-muted-foreground">{candidate.experience} · {candidate.vehicle}</p>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Select Job Opening</Label>
            <Select value={selectedJobId} onValueChange={setSelectedJobId}>
              <SelectTrigger data-testid="select-invite-job">
                <SelectValue placeholder="Choose job opening" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="general">General Logistics Opportunity</SelectItem>
                {jobs.map((j) => (
                  <SelectItem key={j.id} value={j.id}>{j.title} ({j.area})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Invitation Message</Label>
            <Textarea
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Add details about the shift, depot location, and compensation..."
              data-testid="input-invite-message"
            />
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={sending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={sending} onClick={handleSend} data-testid="button-confirm-invite">
            {sending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Send className="mr-1.5 h-4 w-4" />}
            Send Invitation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EmployerCandidates() {
  const { state, jobs, orgName } = useEmployer();
  const { session } = useSession();
  const { toast } = useToast();
  const [city, setCity] = useState('Delhi NCR');
  const [area, setArea] = useState('all');
  const [liveCandidates, setLiveCandidates] = useState<Candidate[] | null>(null);
  const [inviting, setInviting] = useState<Candidate | null>(null);

  useEffect(() => {
    if (liveMode && session) {
      discoverLiveCandidates(city === 'all' ? undefined : city, area === 'all' ? undefined : area).then((data) => {
        setLiveCandidates(data ?? []);
      });
    }
  }, [session, city, area]);

  const availableAreas = useMemo(() => {
    if (city === 'all' || !CITIES[city]) return [];
    return CITIES[city];
  }, [city]);

  const candidatesSource = liveMode ? (liveCandidates ?? []) : state.candidates;
  const list = useMemo(() => {
    return candidatesSource.filter((c) => {
      if (city !== 'all' && c.city && !c.city.toLowerCase().includes(city.toLowerCase()) && !c.area.toLowerCase().includes(city.toLowerCase())) {
        return false;
      }
      if (area !== 'all' && !c.area.toLowerCase().includes(area.toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [candidatesSource, city, area]);

  return (
    <div>
      <PageHeader
        eyebrow={`${orgName} · employer`}
        title="Find Candidates"
        description="Anonymised cards of workers who opted in to discovery. Contact details are masked until authorized."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={city} onValueChange={(v) => { setCity(v); setArea('all'); }}>
              <SelectTrigger className="w-44" data-testid="select-candidate-city">
                <SelectValue placeholder="Region" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Regions</SelectItem>
                {CITY_NAMES.map((c) => (
                  <SelectItem key={c} value={c}>{c}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            {availableAreas.length > 0 && (
              <Select value={area} onValueChange={setArea}>
                <SelectTrigger className="w-44" data-testid="select-candidate-area">
                  <SelectValue placeholder="Locality" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All {city} Localities</SelectItem>
                  {availableAreas.map((a) => (
                    <SelectItem key={a} value={a}>{a}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Link href="/employer/applicants">
              <Button size="sm" variant="outline" className="hidden sm:inline-flex">
                <Users className="mr-1.5 h-3.5 w-3.5" />
                View Applicants
              </Button>
            </Link>
          </div>
        }
      />

      <div className="mb-4 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>
            <strong>Privacy Protection:</strong> Candidates appear under cryptographic handles (e.g. <code>FW-492E4A</code>) to protect worker phone numbers and identity until invited or unlocked.
          </span>
        </span>
        <Link href="/employer/applicants" className="font-semibold text-primary underline shrink-0">
          Go to Applicants &rarr;
        </Link>
      </div>

      {list.length === 0 ? (
        <EmptyState
          icon={UsersRound}
          title={`No discoverable candidates found in ${area !== 'all' ? area : city !== 'all' ? city : 'this region'}`}
          body="Workers must enable discoverability in their profile to appear here. If testing with a real Worker account, verify discoverability is ON."
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {list.map((c, i) => (
            <article key={c.id} className="rise rounded-xl border bg-card p-4 space-y-3" style={{ animationDelay: `${i * 40}ms` }} data-testid={`card-candidate-${c.id}`}>
              <div className="flex items-center justify-between">
                <span className="rounded bg-tarmac px-2 py-1 font-mono text-sm font-bold text-plate">{c.code}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-600">
                  <ShieldCheck className="h-3 w-3" />
                  Masked ID
                </span>
              </div>
              <div>
                <p className="text-sm font-semibold">{c.area}</p>
                <p className="text-xs text-muted-foreground">{c.experience} · {c.vehicle}{c.own_vehicle ? ' (own vehicle)' : ''}</p>
              </div>
              <div className="flex flex-wrap gap-1">{c.skills.map((s) => <span key={s} className="rounded bg-muted px-1.5 py-0.5 text-[11px]">{s}</span>)}</div>
              <p className="text-[11px] text-muted-foreground">{c.languages.join(', ')}</p>
              <div className="flex items-center justify-between border-t border-dashed pt-3">
                <span className={cn('text-xs font-medium', c.available ? 'text-signal' : 'text-muted-foreground')}>{c.available ? 'Available now' : 'Not available'}</span>
                <Button size="sm" variant="outline" onClick={() => setInviting(c)} data-testid={`button-invite-${c.id}`}>
                  <Send className="mr-1 h-3.5 w-3.5" />Invite
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
      <InviteCandidateDialog
        candidate={inviting}
        open={Boolean(inviting)}
        onOpenChange={(o) => { if (!o) setInviting(null); }}
        jobs={jobs}
      />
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
      features: ['Published after moderation', 'Unlimited applicant views', 'Applicant status tracking (Shortlist, Hire, Reject)', 'Zero hidden commission'],
      gateStatus: 'Gated in Pre-Production',
    },
    {
      name: 'Candidate Contact Unlock',
      price: '\u20B910',
      unit: '/ unlock',
      description: 'Unlock verified contact details (full name & phone) for an opted-in candidate.',
      features: ['Worker discoverability consent verified', 'Direct WhatsApp & phone connect', 'Single-org lifetime unlock', 'Instant audit logging'],
      gateStatus: 'Gated in Pre-Production',
    },
    {
      name: 'Hub Subscription (Future)',
      price: '\u20B93,499',
      unit: '/ month + GST',
      description: 'High-volume hiring package for logistics hubs and DSP partners.',
      features: ['Up to 10 active job listings', 'Priority moderation queue', '50 candidate unlocks included', '3 recruiter team seats'],
      gateStatus: 'Coming in Production',
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow={`${orgName} · employer`}
        title="Billing & Pricing"
        description="Official PRD baseline pricing. Real payments remain strictly disabled during pre-production."
      />

      <div className="mb-6 rounded-xl border border-dashed border-primary/30 bg-primary/5 p-4 text-xs space-y-2" role="status">
        <p className="flex items-center gap-2 font-bold text-foreground">
          <CreditCard className="h-4 w-4 text-primary" />
          Pre-Production Payment Gate Active (Owner Decision #8)
        </p>
        <p className="text-muted-foreground">
          Real payment processing is disabled until a payment gateway (Razorpay vs Cashfree) is selected and sandbox API keys are provisioned. The database schema (Migration 008: <code className="font-mono">billing_settings</code>) enforces server-side pricing authority of <strong>\u20B999 per job</strong> and <strong>\u20B910 per candidate unlock</strong> with idempotency and webhook replay defense.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {pricingModels.map((p) => (
          <div key={p.name} className="flex flex-col rounded-2xl border bg-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">{p.name}</h2>
              <span className="rounded bg-muted px-2 py-0.5 text-[10px] font-mono text-muted-foreground">
                {p.gateStatus}
              </span>
            </div>
            <p className="mt-3 font-display text-3xl font-extrabold">
              {p.price}
              <span className="ml-1 text-xs font-normal text-muted-foreground">{p.unit}</span>
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{p.description}</p>
            <ul className="mt-4 flex-1 space-y-1.5 text-xs text-muted-foreground">
              {p.features.map((f) => (
                <li key={f} className="flex items-start gap-1.5 border-b border-dashed pb-1.5">
                  <span className="text-primary font-bold">✓</span>
                  <span>{f}</span>
                </li>
              ))}
            </ul>
            <Button className="mt-5 text-xs" variant="outline" disabled data-testid={`button-plan-${p.name.toLowerCase().replace(/\s+/g, '-')}`}>
              Payments Disabled in Pre-Production
            </Button>
          </div>
        ))}
      </div>

      <h2 className="mb-3 mt-8 text-base font-bold">Invoices & Statements</h2>
      <EmptyState
        icon={CreditCard}
        title="No invoices in pre-production"
        body="GST-compliant tax invoices and Razorpay/Cashfree transaction receipts will appear here once gateway webhook verification is activated."
      />
    </div>
  );
}

const inviteSchema = z.object({ name: z.string().trim().min(2, 'Enter a display name').max(40), role: z.enum(['Recruiter', 'Viewer']) });
type InviteForm = z.infer<typeof inviteSchema>;

export function EmployerTeam() {
  const { state, actions } = usePilot();
  const { orgName, isLive } = useEmployer();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const form = useForm<InviteForm>({ resolver: zodResolver(inviteSchema), defaultValues: { name: '', role: 'Recruiter' } });
  const submit = (v: InviteForm) => {
    if (isLive) {
      toast({
        title: 'Multi-seat invites unavailable yet',
        description: 'Organization seat invitations require verified email delivery (Custom SMTP) before activation.',
        variant: 'destructive',
      });
      setOpen(false);
      return;
    }
    actions.inviteMember(v.name, v.role as TeamMember['role']);
    toast({ title: 'Invite recorded', description: `${v.name} added as ${v.role}.` });
    form.reset(); setOpen(false);
  };
  return (
    <div className="max-w-3xl">
      <PageHeader eyebrow={`${orgName} · employer`} title="Team" description="Manage recruiting collaborators and hiring managers for your organization."
        actions={!isLive ? <Button onClick={() => setOpen(true)} data-testid="button-invite-member"><UserPlus className="mr-1.5 h-4 w-4" />Invite</Button> : undefined} />
      {isLive ? (
        <EmptyState
          icon={Users}
          title="Single-owner organization active"
          body="Your verified employer owner membership is active. Additional recruiter seat invitations will be enabled once Custom SMTP is configured."
        />
      ) : state.team.length === 0 ? <EmptyState icon={Users} title="No teammates" body="Invite a recruiter to help review applicants." /> : (
        <ul className="divide-y rounded-xl border bg-card">
          {state.team.map((m) => (
            <li key={m.id} className="flex items-center gap-3 p-4" data-testid={`row-member-${m.id}`}>
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-tarmac font-mono text-xs font-bold text-plate">{m.name.slice(0, 2).toUpperCase()}</span>
              <div className="flex-1"><p className="font-medium">{m.name}</p><p className="text-xs text-muted-foreground">{m.role}</p></div>
              <StatusPill status={m.status} />
              {m.role !== 'Owner' && <Button size="sm" variant="ghost" onClick={() => actions.removeMember(m.id)} aria-label={`Remove ${m.name}`} data-testid={`button-remove-${m.id}`}><Trash2 className="h-4 w-4" /></Button>}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Invite teammate</DialogTitle><DialogDescription>Send an internal invitation to a recruiting teammate.</DialogDescription></DialogHeader>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(submit)} className="space-y-4">
              <FormField control={form.control} name="name" render={({ field }) => (<FormItem><FormLabel>Display name</FormLabel><FormControl><Input {...field} data-testid="input-member-name" /></FormControl><FormMessage /></FormItem>)} />
              <FormField control={form.control} name="role" render={({ field }) => (
                <FormItem><FormLabel>Role</FormLabel><Select value={field.value} onValueChange={field.onChange}><FormControl><SelectTrigger data-testid="select-member-role"><SelectValue /></SelectTrigger></FormControl>
                  <SelectContent><SelectItem value="Recruiter">Recruiter</SelectItem><SelectItem value="Viewer">Viewer</SelectItem></SelectContent></Select></FormItem>)} />
              <DialogFooter><Button type="submit" data-testid="button-send-invite">Record invite</Button></DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function EmployerMessages() {
  const { orgName } = useEmployer();
  const { session } = useSession();
  const { toast } = useToast();
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeId, setActiveId] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);

  const loadConversations = async () => {
    if (liveMode && session) {
      try {
        const list = await getLiveConversations();
        if (list) {
          setThreads(list);
          if (list.length > 0 && !activeId) {
            setActiveId(list[0].id);
          }
        }
      } catch (err: any) {
        console.error('Error fetching conversations:', err);
      } finally {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadConversations();
    const timer = setInterval(loadConversations, 4000);
    return () => clearInterval(timer);
  }, [session]);

  const activeThread = threads.find((t) => t.id === activeId) || threads[0];
  const msgCount = activeThread?.messages.length ?? 0;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [msgCount]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || !activeThread || sending) return;

    setSending(true);
    try {
      const res = await sendLiveMessage(activeThread.id, body.slice(0, 4000));
      if (!res.ok) {
        toast({ title: 'Message failed', description: res.error, variant: 'destructive' });
      } else {
        setText('');
        await loadConversations();
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow={orgName}
        title="Messages"
        description="Direct communication with shortlisted and invited logistics candidates."
      />
      {threads.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No conversations yet"
          body="When you shortlist an applicant or an applicant accepts your hiring invitation, a conversation appears here."
        />
      ) : (
        <div className="grid overflow-hidden rounded-2xl border bg-card md:h-[600px] md:grid-cols-[300px_1fr]">
          <ul className="border-b overflow-y-auto md:border-b-0 md:border-r">
            {threads.map((t) => {
              const last = t.messages[t.messages.length - 1];
              return (
                <li key={t.id}>
                  <button
                    onClick={() => setActiveId(t.id)}
                    className={cn(
                      'flex w-full gap-3 p-4 text-left transition-colors border-b last:border-b-0',
                      t.id === (activeThread?.id) ? 'bg-plate/20 font-medium' : 'hover:bg-muted'
                    )}
                    data-testid={`button-thread-${t.id}`}
                  >
                    <Monogram name={t.participant} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-1">
                        <span className="truncate text-sm font-semibold">{t.participant}</span>
                        {last?.at && (
                          <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                            {istStamp(last.at)}
                          </span>
                        )}
                      </span>
                      {t.job_title && (
                        <span className="block truncate text-xs text-primary font-medium">
                          {t.job_title}
                        </span>
                      )}
                      <span className="block truncate text-xs text-muted-foreground mt-0.5">
                        {last?.text || 'Conversation opened'}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {activeThread ? (
            <div className="flex min-h-[440px] flex-col">
              <div className="border-b px-4 py-3 flex items-center justify-between">
                <div>
                  <p className="font-semibold text-sm">{activeThread.participant}</p>
                  <p className="text-xs text-muted-foreground">
                    {activeThread.job_title ? `Opening: ${activeThread.job_title} · ` : ''}Phone numbers stay hidden for privacy
                  </p>
                </div>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
                {activeThread.messages.map((m: any) => (
                  <div key={m.id} className={cn('flex', m.from === 'me' && 'justify-end')}>
                    <div
                      className={cn(
                        'max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-sm',
                        m.from === 'me'
                          ? 'rounded-br-sm bg-primary text-primary-foreground'
                          : 'rounded-bl-sm bg-muted text-foreground'
                      )}
                    >
                      {m.text}
                      <span
                        className={cn(
                          'mt-1 block font-mono text-[10px]',
                          m.from === 'me' ? 'text-primary-foreground/70' : 'text-muted-foreground'
                        )}
                      >
                        {istStamp(m.at)}
                      </span>
                    </div>
                  </div>
                ))}
                <div ref={endRef} />
              </div>
              <form onSubmit={handleSend} className="border-t p-3 flex gap-2 items-center bg-card">
                <Input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Type a message to candidate..."
                  className="flex-1"
                  maxLength={4000}
                  disabled={sending}
                  data-testid="input-employer-message"
                />
                <Button type="submit" disabled={!text.trim() || sending} data-testid="button-employer-send">
                  <Send className="h-4 w-4" />
                  <span className="sr-only">Send</span>
                </Button>
              </form>
            </div>
          ) : (
            <div className="flex items-center justify-center p-8 text-muted-foreground text-sm">
              Select a conversation to view messages.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
