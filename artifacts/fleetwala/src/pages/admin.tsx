import { useEffect, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle, Check, CreditCard, FileClock, Gavel, Info, LifeBuoy,
  Pause, ShieldAlert, ShieldCheck, ShieldOff, Users, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { EmptyState, Monogram, PageHeader, Stat, StatusPill } from '@/components/common';
import { usePilot } from '@/lib/store';
import { ago, istDate, istStamp, salaryRange } from '@/lib/format';
import { deliveryCategoryLabel, detectSuspiciousListingClaims } from '@/lib/taxonomy';
import { cn } from '@/lib/utils';
import type { AuditEntry, Employer, EmployerStatus, Job, TicketStatus } from '@/lib/types';
import { getSupabase, useSession } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import { resolveAccountIdentity } from '@/lib/identity';
import { useI18n } from '@/lib/i18n';
import {
  adminReviewLiveEmployer, adminSetLiveJobState, adminUpdateLiveSupportTicket,
  checkIsLiveAdmin, getLiveAdminAuditLog, getLiveAdminEmployers, getLiveAdminJobs,
  getLiveAdminSupportTickets, reviewLiveJob, type LiveSupportTicket,
} from '@/lib/repo';

const ACTOR = 'FleetWala Admin';

export function AdminAccessDenied() {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <ShieldOff className="h-7 w-7" />
      </div>
      <h1 className="text-2xl font-bold tracking-tight text-foreground" data-testid="heading-admin-denied">
        Administrator Access Denied
      </h1>
      <p className="mt-2 text-xs text-muted-foreground leading-relaxed">
        Your account is not an allowlisted administrator in <code>public.admin_principals</code>. Client-side role switching cannot grant access to backend administrative controls.
      </p>
      <div className="mt-6 flex justify-center gap-2">
        <Link href="/" className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90">
          Return to home
        </Link>
      </div>
    </div>
  );
}

function useAdminAccess() {
  const { session } = useSession();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    if (session) {
      checkIsLiveAdmin().then(setIsAdmin);
    } else {
      setIsAdmin(false);
    }
  }, [session]);

  return { isAdmin, isLive: Boolean(session) };
}

function AdminNote() {
  return (
    <p className="mb-5 rounded-lg border border-dashed bg-card px-3 py-2 text-xs text-muted-foreground">
      Admin Trust &amp; Operations console. Access enforced strictly via PostgreSQL <code>admin_principals</code> &amp; Row Level Security.
    </p>
  );
}

export function AdminOverview() {
  const { state } = usePilot();
  const { isAdmin, isLive } = useAdminAccess();
  const { user, roleStatus } = useAuth();
  const { lang } = useI18n();
  const identity = resolveAccountIdentity({ user, roleStatus, lang });
  const [liveJobs, setLiveJobs] = useState<Job[] | null>(null);
  const [liveEmployers, setLiveEmployers] = useState<Employer[] | null>(null);
  const [liveAudit, setLiveAudit] = useState<AuditEntry[] | null>(null);
  const [liveTickets, setLiveTickets] = useState<LiveSupportTicket[] | null>(null);

  useEffect(() => {
    if (isLive && isAdmin) {
      getLiveAdminJobs().then(setLiveJobs);
      getLiveAdminEmployers().then(setLiveEmployers);
      getLiveAdminAuditLog().then(setLiveAudit);
      getLiveAdminSupportTickets().then(setLiveTickets);
    }
  }, [isLive, isAdmin]);

  if (!isLive || isAdmin === false) {
    return <AdminAccessDenied />;
  }

  const jobsSource = isLive ? (liveJobs ?? []) : state.jobs;
  const employersSource = isLive ? (liveEmployers ?? []) : state.employers;
  const auditSource = isLive ? (liveAudit ?? []) : state.audit;
  const ticketsSource = isLive ? (liveTickets ?? []) : state.tickets;

  const pending = jobsSource.filter((j) => j.status === 'pending');
  const flaggedCount = jobsSource.filter(
    (j) => j.is_flagged || detectSuspiciousListingClaims(`${j.title} ${j.description}`).length > 0
  ).length;
  const awaitingEmployers = employersSource.filter(
    (e) => e.status === 'unverified' || e.status === 'info_required' || (e.status as string) === 'pending'
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={!identity.isFallback ? `${identity.displayName} · ${identity.roleSubtitle}` : 'Trust & Operations'}
        title={!identity.isFallback ? `Welcome, ${identity.displayName}` : 'Admin overview'}
        description="Monitor employer KYC, fee-guarded job moderation, safety reports, billing state, and immutable audit logs."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/jobs" className="inline-flex h-8 items-center rounded-md border bg-card px-3 text-xs font-semibold hover:bg-muted">Job Queue</Link>
            <Link href="/admin/employers" className="inline-flex h-8 items-center rounded-md border bg-card px-3 text-xs font-semibold hover:bg-muted">Employers</Link>
            <Link href="/admin/reports" className="inline-flex h-8 items-center rounded-md border bg-card px-3 text-xs font-semibold hover:bg-muted">Safety Reports</Link>
          </div>
        }
      />
      <AdminNote />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Awaiting review" value={pending.length} hint={`${flaggedCount} auto-flagged`} testId="stat-pending" />
        <Stat label="Employer KYC" value={awaitingEmployers} hint="Unverified / Info req." />
        <Stat label="Open tickets" value={ticketsSource.filter((t) => t.status !== 'resolved' && t.status !== 'closed').length} hint="Support & Grievance" />
        <Stat label="Audit events" value={auditSource.length} hint="Immutable log" />
      </div>

      {/* Billing & Platform Guard Oversight */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border bg-card p-4 text-xs space-y-1.5">
          <p className="font-bold text-sm flex items-center gap-1.5">
            <CreditCard className="h-4 w-4 text-primary" /> Billing Gate Status
          </p>
          <p className="text-muted-foreground">
            Payment gateway checkout remains <strong>DISABLED</strong> (<code>billing_settings.enabled = false</code>). Server-side authority prices: ₹99/posting, ₹10/unlock.
          </p>
        </div>
        <div className="rounded-xl border bg-card p-4 text-xs space-y-1.5">
          <p className="font-bold text-sm flex items-center gap-1.5">
            <Users className="h-4 w-4 text-signal" /> Worker Privacy &amp; Fee Policy
          </p>
          <p className="text-muted-foreground">
            Worker discoverability defaults OFF; Aadhaar/ID scans strictly prohibited; 20 applications/day (IST) cap enforced atomically.
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Moderation Queue</h2>
            <Link href="/admin/jobs" className="text-xs font-semibold text-primary underline">Review all</Link>
          </div>
          <ul className="mt-3 divide-y text-sm">
            {pending.slice(0, 6).map((j) => {
              const warns = detectSuspiciousListingClaims(`${j.title} ${j.description}`);
              return (
                <li key={j.id} className="flex items-center justify-between py-2.5 gap-2">
                  <span className="min-w-0">
                    <span className="font-medium block truncate">{j.title}</span>
                    <span className="block text-xs text-muted-foreground">{j.company} · {j.city}</span>
                  </span>
                  {(j.is_flagged || warns.length > 0) && (
                    <span className="shrink-0 rounded bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-800">Flagged</span>
                  )}
                </li>
              );
            })}
            {pending.length === 0 && <li className="py-4 text-xs text-muted-foreground">Moderation queue is clear.</li>}
          </ul>
        </section>

        <section className="rounded-2xl border bg-card p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-bold">Recent Audit Activity</h2>
            <Link href="/admin/audit" className="text-xs font-semibold text-primary underline">Full log</Link>
          </div>
          <ul className="mt-3 space-y-2 font-mono text-xs">
            {auditSource.slice(0, 6).map((a) => (
              <li key={a.id} className="flex gap-3">
                <span className="text-muted-foreground shrink-0">{istStamp(a.at)}</span>
                <span className="font-bold shrink-0">{a.action}</span>
                <span className="truncate">{a.target}</span>
              </li>
            ))}
            {auditSource.length === 0 && <li className="py-4 text-xs text-muted-foreground">No audit events recorded yet.</li>}
          </ul>
        </section>
      </div>
    </div>
  );
}

export function AdminJobs() {
  const { state, actions } = usePilot();
  const { isAdmin, isLive } = useAdminAccess();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [view, setView] = useState<'pending' | 'flagged' | 'approved' | 'paused' | 'closed' | 'rejected'>('pending');
  const [rejecting, setRejecting] = useState<Job | null>(null);
  const [note, setNote] = useState('');
  const [liveJobs, setLiveJobs] = useState<Job[] | null>(null);

  const refreshJobs = () => {
    if (isLive && isAdmin) {
      getLiveAdminJobs().then(setLiveJobs);
      queryClient.invalidateQueries({ queryKey: ['live-jobs'] });
    }
  };

  useEffect(() => {
    refreshJobs();
  }, [isLive, isAdmin]);

  if (!isLive || isAdmin === false) {
    return <AdminAccessDenied />;
  }

  const jobsSource = isLive ? (liveJobs ?? []) : state.jobs;
  const list = jobsSource.filter((j) => {
    if (view === 'flagged') {
      return Boolean(j.is_flagged) || detectSuspiciousListingClaims(`${j.title} ${j.description}`).length > 0;
    }
    return j.status === view;
  });

  const empStatus = (j: Job) => j.employer_status || state.employers.find((e) => e.id === j.employer_id)?.status || 'unverified';

  const handleApprove = async (j: Job) => {
    if (isLive) {
      const res = await reviewLiveJob(j.id, true, 'Approved by trust & safety moderation');
      if (!res.ok) {
        toast({ title: 'Moderation failed', description: res.error, variant: 'destructive' });
        return;
      }
      refreshJobs();
      toast({ title: 'Job Approved', description: `${j.title} is now live.` });
      return;
    }
    actions.setJobStatus(j.id, 'approved', ACTOR, '');
  };

  const handleReject = async () => {
    if (!rejecting) return;
    if (isLive) {
      const res = await reviewLiveJob(rejecting.id, false, note.trim());
      if (!res.ok) {
        toast({ title: 'Moderation failed', description: res.error, variant: 'destructive' });
        setRejecting(null);
        return;
      }
      refreshJobs();
      toast({ title: 'Sent back to draft', description: note.trim() });
      setRejecting(null);
      return;
    }
    actions.setJobStatus(rejecting.id, 'draft', ACTOR, note.trim());
    setRejecting(null);
  };

  const handleAdminState = async (j: Job, nextState: 'paused' | 'closed', reason: string) => {
    if (isLive) {
      const res = await adminSetLiveJobState(j.id, nextState, reason);
      if (!res.ok) {
        toast({ title: 'State update failed', description: res.error, variant: 'destructive' });
        return;
      }
      refreshJobs();
      toast({ title: nextState === 'paused' ? 'Job paused' : 'Job closed', description: j.title });
      return;
    }
    actions.setJobStatus(j.id, nextState, ACTOR, reason);
  };

  return (
    <div>
      <PageHeader eyebrow="Trust & safety" title="Delivery Job Moderation" description="Verify delivery-only roles, fee-free terms, and verified employer eligibility." />
      <AdminNote />

      <div className="mb-4 flex flex-wrap gap-1.5">
        {(['pending', 'flagged', 'approved', 'paused', 'closed', 'rejected'] as const).map((s) => {
          const count =
            s === 'flagged'
              ? jobsSource.filter((j) => j.is_flagged || detectSuspiciousListingClaims(`${j.title} ${j.description}`).length > 0).length
              : jobsSource.filter((j) => j.status === s).length;
          return (
            <button
              key={s}
              onClick={() => setView(s)}
              className={cn('rounded-full border px-3 py-1 text-xs font-medium capitalize', view === s ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}
              data-testid={`filter-moderation-${s}`}
            >
              {s} <span className="font-mono opacity-75">({count})</span>
            </button>
          );
        })}
      </div>

      {list.length === 0 ? (
        <EmptyState icon={Gavel} title="Nothing in this queue" body="No listings match the selected moderation tab." />
      ) : (
        <div className="space-y-3">
          {list.map((j) => {
            const warnings = detectSuspiciousListingClaims(`${j.title} ${j.description}`);
            return (
              <article key={j.id} className={cn('rise flex flex-col gap-4 rounded-xl border bg-card p-4 md:flex-row md:items-center', (j.is_flagged || warnings.length > 0) && 'border-l-4 border-l-amber-500')} data-testid={`card-moderation-${j.id}`}>
                <Monogram name={j.company} size="sm" />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-semibold">{j.title}</p>
                    <span className="text-xs text-muted-foreground">· {j.company}</span>
                    <StatusPill status={empStatus(j)} />
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {deliveryCategoryLabel(j.delivery_category ?? j.category, 'en')} · {j.area}, {j.city} · {salaryRange(j)} · closes {istDate(j.expires_at)}
                  </p>
                  <p className="mt-1.5 line-clamp-2 text-xs text-foreground/85">{j.description}</p>
                  {(j.is_flagged || warnings.length > 0) && (
                    <p className="mt-1.5 inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5" /> {j.flag_reason || warnings.join(' ')}
                    </p>
                  )}
                  {j.moderation_note && <p className="mt-1 text-xs font-semibold text-amber-700">{j.moderation_note}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  {j.status === 'pending' && (
                    <>
                      <Button size="sm" variant="outline" onClick={() => { setRejecting(j); setNote(''); }} data-testid={`button-reject-${j.id}`}>
                        <X className="mr-1 h-4 w-4" /> Send back
                      </Button>
                      <Button size="sm" onClick={() => handleApprove(j)} data-testid={`button-approve-${j.id}`}>
                        <Check className="mr-1 h-4 w-4" /> Approve
                      </Button>
                    </>
                  )}
                  {j.status === 'approved' && (
                    <Button size="sm" variant="outline" onClick={() => handleAdminState(j, 'paused', 'Paused by moderation')} data-testid={`button-admin-pause-${j.id}`}>
                      <Pause className="mr-1 h-4 w-4" /> Pause
                    </Button>
                  )}
                  {j.status === 'paused' && (
                    <Button size="sm" variant="outline" onClick={() => handleAdminState(j, 'closed', 'Closed by moderation')} data-testid={`button-admin-close-${j.id}`}>
                      Close
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Dialog open={!!rejecting} onOpenChange={(o) => !o && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send back to draft</DialogTitle>
            <DialogDescription>Provide a clear reason visible to the employer.</DialogDescription>
          </DialogHeader>
          <Label htmlFor="mod-note">Moderation reason (min 5 characters)</Label>
          <Textarea id="mod-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Remove upfront bag deposit requirement" data-testid="input-moderation-note" />
          <DialogFooter>
            <Button disabled={note.trim().length < 5} onClick={handleReject} data-testid="button-confirm-reject">Send back</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AdminEmployers() {
  const { state, actions } = usePilot();
  const { isAdmin, isLive } = useAdminAccess();
  const { toast } = useToast();
  const [liveEmployers, setLiveEmployers] = useState<Employer[] | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | EmployerStatus>('all');
  const [actionModal, setActionModal] = useState<{ employer: Employer; targetState: 'info_required' | 'rejected' | 'suspended' } | null>(null);
  const [reasonNote, setReasonNote] = useState('');

  const refreshEmployers = () => {
    if (isLive && isAdmin) {
      getLiveAdminEmployers().then(setLiveEmployers);
    }
  };

  useEffect(() => {
    refreshEmployers();
  }, [isLive, isAdmin]);

  if (!isLive || isAdmin === false) {
    return <AdminAccessDenied />;
  }

  const employersSource = isLive ? (liveEmployers ?? []) : state.employers;
  const filtered = employersSource.filter((e) => statusFilter === 'all' || e.status === statusFilter);

  const handleVerify = async (e: Employer) => {
    if (isLive) {
      const res = await adminReviewLiveEmployer(e.id, 'verified', 'Verified by FleetWala Trust & Safety');
      if (!res.ok) {
        toast({ title: 'Verification failed', description: res.error, variant: 'destructive' });
        return;
      }
      refreshEmployers();
      toast({ title: 'Employer Verified', description: `${e.name} is authorized to publish listings.` });
      return;
    }
    actions.setEmployerStatus(e.id, 'verified');
  };

  const handleReasonSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!actionModal || reasonNote.trim().length < 5) return;
    const { employer, targetState } = actionModal;
    if (isLive) {
      const res = await adminReviewLiveEmployer(employer.id, targetState, reasonNote.trim());
      if (!res.ok) {
        toast({ title: 'Action failed', description: res.error, variant: 'destructive' });
        return;
      }
      refreshEmployers();
      toast({ title: `Marked ${targetState.replace('_', ' ')}`, description: employer.name });
    } else {
      actions.setEmployerStatus(employer.id, targetState);
    }
    setActionModal(null);
    setReasonNote('');
  };

  return (
    <div>
      <PageHeader eyebrow="Trust & safety" title="Employer KYC & Verification" description="Verify legitimate delivery organizations, request clarification, reject, or suspend accounts cleanly." />
      <AdminNote />

      <div className="mb-4 flex flex-wrap gap-1.5">
        {(['all', 'unverified', 'info_required', 'verified', 'rejected', 'suspended'] as const).map((s) => (
          <button
            key={s}
            onClick={() => setStatusFilter(s)}
            className={cn('rounded-full border px-3 py-1 text-xs font-medium capitalize', statusFilter === s ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted')}
          >
            {s.replace('_', ' ')}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Employer</TableHead>
              <TableHead className="hidden md:table-cell">City</TableHead>
              <TableHead className="hidden md:table-cell">Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((e) => (
              <TableRow key={e.id} data-testid={`row-employer-${e.id}`}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <Monogram name={e.name} size="sm" />
                    <div>
                      <p className="font-semibold">{e.name}</p>
                      <p className="text-xs text-muted-foreground">{e.kind} · joined {ago(e.joined)}</p>
                    </div>
                  </div>
                </TableCell>
                <TableCell className="hidden md:table-cell">{e.city}</TableCell>
                <TableCell className="hidden md:table-cell text-xs font-mono">{e.kind}</TableCell>
                <TableCell><StatusPill status={e.status} testId={`status-employer-${e.id}`} /></TableCell>
                <TableCell>
                  <div className="flex flex-wrap justify-end gap-1">
                    {e.status !== 'verified' && (
                      <Button size="sm" variant="outline" onClick={() => handleVerify(e)} data-testid={`button-verify-${e.id}`}>
                        <ShieldCheck className="mr-1 h-3.5 w-3.5" /> Verify
                      </Button>
                    )}
                    {e.status !== 'info_required' && e.status !== 'suspended' && (
                      <Button size="sm" variant="ghost" onClick={() => { setActionModal({ employer: e, targetState: 'info_required' }); setReasonNote(''); }}>
                        <Info className="mr-1 h-3.5 w-3.5" /> Request Info
                      </Button>
                    )}
                    {e.status !== 'suspended' && (
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={() => { setActionModal({ employer: e, targetState: 'suspended' }); setReasonNote(''); }} data-testid={`button-suspend-${e.id}`}>
                        <ShieldOff className="mr-1 h-3.5 w-3.5" /> Suspend
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-xs text-muted-foreground">No employers match this status filter.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={Boolean(actionModal)} onOpenChange={(o) => !o && setActionModal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="capitalize">
              {actionModal?.targetState.replace('_', ' ')} · {actionModal?.employer.name}
            </DialogTitle>
            <DialogDescription>Provide a mandatory audit reason visible to administrators and logged in audit history.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReasonSubmit} className="space-y-3 text-xs">
            <Label>Reason / Requested Clarification (min 5 characters)</Label>
            <Textarea rows={3} value={reasonNote} onChange={(e) => setReasonNote(e.target.value)} required />
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setActionModal(null)}>Cancel</Button>
              <Button type="submit" disabled={reasonNote.trim().length < 5} variant={actionModal?.targetState === 'suspended' ? 'destructive' : 'default'}>
                Confirm Action
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

interface SafetyReportRow {
  id: string;
  report_kind: string;
  reason_code: string;
  details: string;
  status: string;
  created_at: string;
}

export function AdminReports() {
  const { isAdmin, isLive } = useAdminAccess();
  const { toast } = useToast();
  const [reports, setReports] = useState<SafetyReportRow[]>([]);
  const [loading, setLoading] = useState(true);

  const loadReports = async () => {
    const c = getSupabase();
    if (!c) { setLoading(false); return; }
    setLoading(true);
    const { data, error } = await c
      .from('user_reports')
      .select('id, report_kind, reason_code, details, status, resolution_note, created_at')
      .order('created_at', { ascending: false })
      .limit(100);
    if (!error && Array.isArray(data)) {
      setReports(
        data.map((r: any) => ({
          id: r.id,
          report_kind: r.report_kind || 'job',
          reason_code: r.reason_code || 'user_report',
          details: r.details,
          status: r.status || 'open',
          created_at: r.created_at,
        }))
      );
    } else {
      const { data: legacy } = await c
        .from('user_reports')
        .select('id, details, status, created_at')
        .order('created_at', { ascending: false })
        .limit(100);
      setReports(
        (legacy ?? []).map((r: any) => ({
          id: r.id,
          report_kind: 'job',
          reason_code: 'user_report',
          details: r.details,
          status: r.status || 'open',
          created_at: r.created_at,
        }))
      );
    }
    setLoading(false);
  };

  useEffect(() => {
    if (isLive && isAdmin) loadReports();
  }, [isLive, isAdmin]);

  if (!isLive || isAdmin === false) {
    return <AdminAccessDenied />;
  }

  const updateReportStatus = async (id: string, status: string) => {
    const c = getSupabase();
    if (!c) return;
    const { error } = await c.rpc('admin_resolve_report', {
      p_report_id: id,
      p_status: status as any,
      p_resolution_note: `Status updated to ${status} via Trust & Safety console`,
    });
    if (error) {
      const { error: fallbackErr } = await c.from('user_reports').update({ status }).eq('id', id);
      if (fallbackErr) {
        toast({ title: 'Could not update report', description: fallbackErr.message, variant: 'destructive' });
        return;
      }
    }
    toast({ title: `Report marked ${status.replace('_', ' ')}` });
    loadReports();
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Trust & Safety"
        title="Safety & Fee-Scam Reports"
        description="Inspect worker & employer safety escalations (fee demands, fake jobs, abuse)."
      />
      <AdminNote />
      {loading ? (
        <p className="text-xs text-muted-foreground">Loading safety reports...</p>
      ) : reports.length === 0 ? (
        <EmptyState icon={ShieldAlert} title="No safety reports" body="Zero open fee-scam or harassment reports in the queue." />
      ) : (
        <div className="space-y-3">
          {reports.map((r) => (
            <article key={r.id} className="rounded-xl border bg-card p-4 space-y-2 shadow-xs" data-testid={`card-report-${r.id}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-destructive/10 px-2 py-0.5 text-[11px] font-bold uppercase text-destructive">
                    {r.report_kind} · {r.reason_code.replace('_', ' ')}
                  </span>
                  <span className="text-xs text-muted-foreground">{ago(r.created_at)}</span>
                </div>
                <Select value={r.status} onValueChange={(v) => updateReportStatus(r.id, v)}>
                  <SelectTrigger className="w-36 h-8 text-xs" data-testid={`select-report-status-${r.id}`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="open">Open</SelectItem>
                    <SelectItem value="in_progress">In progress</SelectItem>
                    <SelectItem value="resolved">Resolved</SelectItem>
                    <SelectItem value="closed">Closed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <p className="text-sm">{r.details}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminAudit() {
  const { state } = usePilot();
  const { isAdmin, isLive } = useAdminAccess();
  const [q, setQ] = useState('');
  const [liveAudit, setLiveAudit] = useState<AuditEntry[] | null>(null);

  useEffect(() => {
    if (isLive && isAdmin) {
      getLiveAdminAuditLog().then(setLiveAudit);
    }
  }, [isLive, isAdmin]);

  if (!isLive || isAdmin === false) {
    return <AdminAccessDenied />;
  }

  const auditSource = isLive ? (liveAudit ?? []) : state.audit;
  const list = useMemo(
    () => auditSource.filter((a) => `${a.actor} ${a.action} ${a.target} ${a.reason ?? ''}`.toLowerCase().includes(q.toLowerCase())),
    [auditSource, q]
  );

  return (
    <div>
      <PageHeader
        eyebrow="Trust & safety"
        title="Audit Log"
        description="Append-only security and moderation audit history."
        actions={<Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter events..." className="w-56" aria-label="Filter audit log" data-testid="input-audit-filter" />}
      />
      {list.length === 0 ? (
        <EmptyState icon={FileClock} title="No matching events" body={auditSource.length === 0 ? 'No audit events recorded yet.' : 'Try a different filter.'} />
      ) : (
        <div className="overflow-hidden rounded-xl border bg-sidebar font-mono text-xs text-sidebar-foreground">
          {list.map((a) => (
            <div key={a.id} className="grid grid-cols-[120px_1fr] gap-2 border-b border-sidebar-border px-4 py-2.5 md:grid-cols-[150px_140px_160px_1fr]" data-testid={`row-audit-${a.id}`}>
              <span className="text-sidebar-foreground/60">{istStamp(a.at)}</span>
              <span className="hidden md:block truncate">{a.actor}</span>
              <span className="font-bold text-accent">{a.action}</span>
              <span className="col-span-2 truncate md:col-span-1">{a.target}{a.reason ? ` — ${a.reason}` : ''}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminSupport() {
  const { state, actions } = usePilot();
  const { isAdmin, isLive } = useAdminAccess();
  const { toast } = useToast();
  const [liveTickets, setLiveTickets] = useState<LiveSupportTicket[] | null>(null);

  const refreshTickets = () => {
    if (isLive && isAdmin) {
      getLiveAdminSupportTickets().then(setLiveTickets);
    }
  };

  useEffect(() => {
    refreshTickets();
  }, [isLive, isAdmin]);

  if (!isLive || isAdmin === false) {
    return <AdminAccessDenied />;
  }

  const handleStatusChange = async (id: string, nextStatus: TicketStatus) => {
    if (isLive) {
      const res = await adminUpdateLiveSupportTicket(id, nextStatus);
      if (!res.ok) {
        toast({ title: 'Could not update ticket', description: res.error, variant: 'destructive' });
        return;
      }
      refreshTickets();
      toast({ title: 'Ticket status updated', description: `Marked ${nextStatus.replace('_', ' ')}` });
      return;
    }
    actions.setTicketStatus(id, nextStatus);
  };

  const ticketsSource = isLive
    ? (liveTickets ?? []).map((t) => ({ ...t, from: 'user' as const }))
    : state.tickets;

  return (
    <div>
      <PageHeader eyebrow="Trust & safety" title="Support & Grievance Queue" description="Safety and DPDP requests sorted highest first." />
      <AdminNote />
      {ticketsSource.length === 0 ? (
        <EmptyState icon={LifeBuoy} title="Inbox zero" body="No support requests." />
      ) : (
        <div className="space-y-3">
          {[...ticketsSource]
            .sort((a, b) => Number(/safety|scam|dpdp|erasure/i.test(b.topic + b.subject)) - Number(/safety|scam|dpdp|erasure/i.test(a.topic + a.subject)))
            .map((t) => (
              <article key={t.id} className={cn('rounded-xl border bg-card p-4', /safety|scam/i.test(t.topic) && t.status !== 'resolved' && 'border-l-4 border-l-amber-500')} data-testid={`card-ticket-${t.id}`}>
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div>
                    <p className="font-semibold">{t.subject}</p>
                    <p className="text-xs text-muted-foreground">{t.topic} · from {t.from} · {ago(t.created_at)}</p>
                    <p className="mt-2 text-sm">{t.body}</p>
                  </div>
                  <Select value={t.status === 'closed' ? 'resolved' : t.status} onValueChange={(v) => handleStatusChange(t.id, v as TicketStatus)}>
                    <SelectTrigger className="w-40" data-testid={`select-ticket-status-${t.id}`}><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="open">Open</SelectItem>
                      <SelectItem value="in_progress">In progress</SelectItem>
                      <SelectItem value="resolved">Resolved</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </article>
            ))}
        </div>
      )}
    </div>
  );
}
