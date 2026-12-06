import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Bell, CalendarClock, Check, CheckCheck, ClipboardList, Download, Eye, EyeOff,
  Flag, Lock, LogOut, MessageSquare, RotateCcw, Search, Send, ShieldAlert,
  ShieldCheck, Trash2, UserRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { EmptyState, Meter, Monogram, PageHeader, StatusPill } from '@/components/common';
import { EXPERIENCE, VEHICLES } from '@/lib/fixtures';
import { ALL_CITIES, getLocalitiesForCity, getStateForCity } from '@/lib/locations';
import { DELIVERY_CATEGORIES, EMPLOYMENT_TYPES, deliveryCategoryLabel } from '@/lib/taxonomy';
import { profileProgress, usePilot } from '@/lib/store';
import { ago, istStamp } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { AppStatus, Application, Interview, Notice, Thread, WorkerProfile } from '@/lib/types';
import { MobileOtpForm } from '@/components/mobile-otp-form';
import { type AuthCapabilities, fetchAuthCapabilities, getSupabase, liveMode, useSession } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import { resolveAccountIdentity } from '@/lib/identity';
import {
  getLiveApplications, getLiveConversations, getLiveNotifications,
  getLiveWorkerInterviews, getLiveWorkerInvitations, getLiveWorkerProfile,
  markAllLiveNotificationsRead, markLiveNotificationRead,
  respondToLiveCandidateInvitation, respondToLiveInterview,
  saveLiveWorkerProfileV2, sendLiveMessage, setLiveApplicationStatus,
  setLiveWorkerDiscoverability, submitLiveSafetyReport,
  submitLiveSupportTicket, submitLiveWorkerAccountRequest,
} from '@/lib/repo';

const STAGE_ORDER: AppStatus[] = ['applied', 'viewed', 'shortlisted', 'interview_scheduled', 'selected', 'hired', 'joined'];

function StageTimeline({ status }: { status: AppStatus }) {
  if (status === 'rejected' || status === 'withdrawn') {
    return (
      <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
        <StatusPill status={status} />
        <span>Closed in pipeline</span>
      </div>
    );
  }
  const activeIdx = Math.max(0, STAGE_ORDER.indexOf(status));
  return (
    <div className="mt-3 space-y-1">
      <div className="grid grid-cols-7 gap-1">
        {STAGE_ORDER.map((st, idx) => (
          <div
            key={st}
            title={st.replace('_', ' ')}
            className={cn(
              'h-1.5 rounded-full transition-colors',
              idx <= activeIdx ? 'bg-primary' : 'bg-muted'
            )}
          />
        ))}
      </div>
      <div className="flex justify-between text-[10px] text-muted-foreground">
        <span>Applied</span>
        <span className="font-semibold text-primary capitalize">{status.replace('_', ' ')}</span>
        <span>Joined</span>
      </div>
    </div>
  );
}

function InterviewCards({ interviews, onRespond }: { interviews: Interview[]; onRespond: () => void }) {
  const { toast } = useToast();
  const { roleStatus } = useAuth();
  const [, navigate] = useLocation();
  const [noteOpenId, setNoteOpenId] = useState<string | null>(null);
  const [noteAction, setNoteAction] = useState<'reschedule' | 'decline'>('reschedule');
  const [noteText, setNoteText] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const act = async (id: string, action: 'accept' | 'decline' | 'reschedule', note?: string) => {
    if (liveMode && (action === 'accept' || action === 'reschedule') && !roleStatus.isAdmin && !roleStatus.phoneVerified) {
      toast({ title: 'Mobile verification required', description: 'Please verify your +91 mobile number before accepting or rescheduling an interview.' });
      navigate('/verify-mobile?next=%2Fapplications');
      return;
    }
    setBusyId(id);
    const res = await respondToLiveInterview(id, action, note);
    setBusyId(null);
    if (!res.ok) {
      toast({ title: 'Could not update interview', description: res.error, variant: 'destructive' });
      return;
    }
    toast({
      title: action === 'accept' ? 'Interview confirmed' : action === 'reschedule' ? 'Reschedule requested' : 'Interview declined',
    });
    setNoteOpenId(null);
    setNoteText('');
    onRespond();
  };

  if (interviews.length === 0) {
    return (
      <EmptyState
        icon={CalendarClock}
        title="No interviews scheduled yet"
        body="When an employer schedules a call, video, or hub walk-in interview, you can accept or reschedule it here."
      />
    );
  }

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {interviews.map((iv) => (
        <article key={iv.id} className="rounded-xl border bg-card p-4 shadow-xs" data-testid={`row-interview-${iv.id}`}>
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="font-bold text-sm">{iv.job_title || 'Delivery Interview'}</p>
              <p className="text-xs text-muted-foreground">{iv.company || 'Verified Employer'}</p>
            </div>
            <StatusPill status={iv.status} />
          </div>

          <dl className="mt-3 space-y-1 rounded-lg bg-muted/40 p-3 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">When (IST)</dt>
              <dd className="font-semibold">{istStamp(iv.scheduled_at)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted-foreground">Mode</dt>
              <dd className="font-semibold capitalize">{iv.interview_mode.replace('_', ' ')}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Details / Hub</dt>
              <dd className="font-medium mt-0.5">{iv.location_or_details}</dd>
            </div>
            {iv.interviewer_name && (
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">Interviewer</dt>
                <dd className="font-medium">{iv.interviewer_name}</dd>
              </div>
            )}
          </dl>

          {iv.employer_note && (
            <p className="mt-2 text-xs text-muted-foreground">Note: {iv.employer_note}</p>
          )}

          {(iv.status === 'scheduled' || iv.status === 'rescheduled') && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={busyId === iv.id}
                onClick={() => act(iv.id, 'accept')}
                className="text-xs"
              >
                Accept Slot
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busyId === iv.id}
                onClick={() => { setNoteOpenId(iv.id); setNoteAction('reschedule'); }}
                className="text-xs"
              >
                Request Reschedule
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busyId === iv.id}
                onClick={() => { setNoteOpenId(iv.id); setNoteAction('decline'); }}
                className="text-xs text-destructive"
              >
                Decline
              </Button>
            </div>
          )}
        </article>
      ))}

      <Dialog open={Boolean(noteOpenId)} onOpenChange={(o) => !o && setNoteOpenId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{noteAction === 'reschedule' ? 'Request Interview Reschedule' : 'Decline Interview'}</DialogTitle>
            <DialogDescription>Add your preferred slot or brief reason for the recruiter.</DialogDescription>
          </DialogHeader>
          <Textarea
            rows={3}
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder={noteAction === 'reschedule' ? 'e.g. Available tomorrow after 2 PM IST' : 'Optional note...'}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNoteOpenId(null)}>Cancel</Button>
            <Button
              variant={noteAction === 'decline' ? 'destructive' : 'default'}
              onClick={() => noteOpenId && act(noteOpenId, noteAction, noteText.trim() || undefined)}
            >
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function Applications() {
  const { state, actions } = usePilot();
  const { session, user } = useSession();
  const { roleStatus } = useAuth();
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [tab, setTab] = useState<'active' | 'interviews' | 'invitations' | 'closed'>('active');
  const activeLive = liveMode && Boolean(session && user?.id);
  const uid = user?.id ?? null;

  const { data: liveApps } = useQuery({
    queryKey: ['worker-applications', uid],
    enabled: activeLive,
    queryFn: () => getLiveApplications(),
    staleTime: 30_000,
  });

  const { data: liveJobsData } = useQuery({
    queryKey: ['live-jobs'],
    enabled: liveMode,
    queryFn: () => import('@/lib/repo').then((m) => m.getLiveJobs()),
    staleTime: 30_000,
  });

  const { data: liveInvitations = [] } = useQuery({
    queryKey: ['worker-invitations', uid],
    enabled: activeLive,
    queryFn: () => getLiveWorkerInvitations(),
    staleTime: 30_000,
  });

  const { data: liveInterviews = [] } = useQuery({
    queryKey: ['worker-interviews', uid],
    enabled: activeLive,
    queryFn: () => getLiveWorkerInterviews(),
    staleTime: 30_000,
  });

  const appsSource = activeLive ? (liveApps ?? []) : state.applications;
  const jobsPool = liveMode ? (liveJobsData ?? []) : state.jobs;

  const list = appsSource.filter((a) =>
    tab === 'active' ? a.status !== 'withdrawn' && a.status !== 'rejected' : a.status === 'withdrawn' || a.status === 'rejected'
  );
  const openCount = appsSource.filter((a) => a.status !== 'withdrawn' && a.status !== 'rejected').length;
  const closedCount = appsSource.length - openCount;
  const pendingInvites = liveInvitations.filter((inv) => inv.status === 'pending').length;

  const handleInviteResponse = async (invitationId: string, accept: boolean) => {
    if (liveMode && accept && !roleStatus.isAdmin && !roleStatus.phoneVerified) {
      toast({ title: 'Mobile verification required', description: 'Verify your 10-digit Indian mobile number before accepting a hiring invitation.' });
      navigate('/verify-mobile?next=%2Fapplications');
      return;
    }
    const res = await respondToLiveCandidateInvitation(invitationId, accept);
    if (!res.ok) {
      toast({ title: 'Could not update invitation', description: res.error, variant: 'destructive' });
      return;
    }
    queryClient.invalidateQueries({ queryKey: ['worker-invitations', uid] });
    queryClient.invalidateQueries({ queryKey: ['worker-applications', uid] });
    toast({
      title: accept ? 'Invitation accepted' : 'Invitation declined',
      description: accept ? 'A direct conversation is now open in Messages.' : 'Recruiter cannot contact you for this role.',
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Worker"
        title="Applications & Interviews"
        description="Track every application across our 7 hiring stages: Applied, Viewed, Shortlisted, Interview Scheduled, Selected, Hired & Joined."
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="active" data-testid="tab-active">Active ({openCount})</TabsTrigger>
          <TabsTrigger value="interviews" data-testid="tab-interviews">Interviews ({liveInterviews.length})</TabsTrigger>
          <TabsTrigger value="invitations" data-testid="tab-invitations">Invitations ({pendingInvites})</TabsTrigger>
          <TabsTrigger value="closed" data-testid="tab-closed">Closed ({closedCount})</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === 'interviews' ? (
        <InterviewCards
          interviews={liveInterviews}
          onRespond={() => queryClient.invalidateQueries({ queryKey: ['worker-interviews', uid] })}
        />
      ) : tab === 'invitations' ? (
        liveInvitations.length === 0 ? (
          <EmptyState
            icon={MessageSquare}
            title="No employer invitations yet"
            body="When discoverability is ON and a verified employer invites you to apply, it appears here with consent controls."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {liveInvitations.map((inv) => (
              <article key={inv.id} className="rounded-xl border bg-card p-4" data-testid={`row-invitation-${inv.id}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-sm">{inv.job_title}</p>
                    <p className="text-xs text-muted-foreground">{inv.employer_name}</p>
                  </div>
                  <StatusPill status={inv.status === 'accepted' ? 'shortlisted' : inv.status === 'declined' ? 'rejected' : 'applied'} />
                </div>
                {inv.message && <p className="mt-2 rounded-lg bg-muted/50 p-2.5 text-xs">{inv.message}</p>}
                {inv.status === 'pending' && (
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" onClick={() => handleInviteResponse(inv.id, true)} data-testid={`button-accept-invite-${inv.id}`}>
                      Accept &amp; Chat
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => handleInviteResponse(inv.id, false)} data-testid={`button-decline-invite-${inv.id}`}>
                      Decline
                    </Button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )
      ) : list.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={tab === 'active' ? 'No active applications yet' : 'No closed applications'}
          body="Browse verified delivery openings near your hub and apply in one tap."
          action={<Link href="/jobs" className="font-semibold text-primary underline">Browse delivery jobs</Link>}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((a: Application) => {
            const j = jobsPool.find((x) => x.id === a.job_id);
            const title = a.job_title || j?.title || 'Delivery role';
            const companyName = a.company || j?.company || 'Verified employer';
            const areaCity = a.area || j?.area ? `${a.area || j?.area}, ${a.city || j?.city || ''}` : 'Local hub';
            return (
              <article key={a.id} className="rounded-xl border bg-card p-4 shadow-xs" data-testid={`row-application-${a.id}`}>
                <div className="flex items-start gap-3">
                  <Monogram name={companyName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link href={`/jobs/${a.job_id}`} className="font-bold hover:underline truncate">{title}</Link>
                      <StatusPill status={a.status} />
                    </div>
                    <p className="text-xs text-muted-foreground">{companyName} · {areaCity} · Applied {ago(a.created_at)}</p>
                    <StageTimeline status={a.status} />
                  </div>
                </div>

                {a.status !== 'withdrawn' && a.status !== 'rejected' && a.status !== 'joined' && (
                  <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t pt-2.5">
                    {['shortlisted', 'interview_scheduled', 'selected', 'hired'].includes(a.status) && (
                      <Link href="/messages" className="text-xs font-semibold text-primary underline">Open chat</Link>
                    )}
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="sm" className="h-7 text-xs" data-testid={`button-withdraw-${a.id}`}>Withdraw</Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Withdraw this application?</AlertDialogTitle>
                          <AlertDialogDescription>{companyName} will see it as withdrawn.</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Keep it</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={async () => {
                              if (liveMode && session) {
                                const res = await setLiveApplicationStatus(a.id, 'withdrawn');
                                if (!res.ok) {
                                  toast({ title: 'Could not withdraw', description: res.error, variant: 'destructive' });
                                  return;
                                }
                                queryClient.invalidateQueries({ queryKey: ['worker-applications', uid] });
                                toast({ title: 'Application withdrawn' });
                                return;
                              }
                              actions.withdraw(a.id);
                              toast({ title: 'Application withdrawn' });
                            }}
                            data-testid="button-confirm-withdraw"
                          >
                            Withdraw
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function Interviews() {
  const { session, user } = useSession();
  const queryClient = useQueryClient();
  const uid = user?.id ?? null;
  const activeLive = liveMode && Boolean(session && uid);

  const { data: liveInterviews = [] } = useQuery({
    queryKey: ['worker-interviews', uid],
    enabled: activeLive,
    queryFn: () => getLiveWorkerInterviews(),
    staleTime: 30_000,
  });

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Worker"
        title="Scheduled Interviews"
        description="Confirm, reschedule, or decline interviews scheduled by hiring managers."
      />
      <InterviewCards
        interviews={liveInterviews}
        onRespond={() => queryClient.invalidateQueries({ queryKey: ['worker-interviews', uid] })}
      />
    </div>
  );
}

export function Messages() {
  const { state, actions } = usePilot();
  const { session } = useSession();
  const { roleStatus } = useAuth();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const mobileUnverified = liveMode && Boolean(session) && !roleStatus.isAdmin && !roleStatus.phoneVerified;
  const [liveThreads, setLiveThreads] = useState<Thread[] | null>(null);
  const [activeId, setActiveId] = useState('');
  const [threadSearch, setThreadSearch] = useState('');
  const [text, setText] = useState('');
  const [sendFailed, setSendFailed] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('fee_asked');
  const [reportDetails, setReportDetails] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  const refreshThreads = () => {
    if (liveMode && session) {
      getLiveConversations().then((threads) => {
        setLiveThreads(threads);
        if (threads && threads.length > 0 && !activeId) {
          setActiveId(threads[0].id);
        }
      });
    }
  };

  useEffect(() => {
    refreshThreads();
    const timer = setInterval(refreshThreads, 5000);
    return () => clearInterval(timer);
  }, [session]);

  const threadsSource = useMemo(() => {
    const base = (liveMode && session) ? (liveThreads ?? []) : state.threads;
    const needle = threadSearch.trim().toLowerCase();
    if (!needle) return base;
    return base.filter((t) => `${t.participant} ${t.job_title ?? ''}`.toLowerCase().includes(needle));
  }, [liveThreads, state.threads, session, threadSearch]);

  const currentActiveId = activeId || (threadsSource[0]?.id ?? '');
  const thread = threadsSource.find((t) => t.id === currentActiveId);
  const count = thread?.messages.length ?? 0;
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [count]);

  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (mobileUnverified) {
      toast({ title: 'Mobile verification required', description: 'Verify your mobile number via SMS OTP before sending hiring messages.' });
      navigate('/verify-mobile?next=%2Fmessages');
      return;
    }
    const msgText = text.trim();
    if (!msgText || !thread) return;
    setSendFailed(false);

    if (liveMode && session) {
      const res = await sendLiveMessage(thread.id, msgText.slice(0, 600));
      if (res.ok) {
        setText('');
        refreshThreads();
      } else {
        setSendFailed(true);
        toast({ title: 'Message failed to send', description: res.error, variant: 'destructive' });
      }
      return;
    }

    actions.sendMessage(thread.id, msgText.slice(0, 600));
    setText('');
  };

  const submitChatReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!thread || reportDetails.trim().length < 10) return;
    const res = await submitLiveSafetyReport({
      reportKind: 'message',
      jobId: thread.job_id || undefined,
      reasonCode: reportReason,
      details: `[Thread ${thread.id} / ${thread.participant}] ${reportDetails.trim()}`,
    });
    if (res.ok) {
      setReportOpen(false);
      setReportDetails('');
      toast({ title: 'Report recorded', description: 'Moderators will review this conversation urgently.' });
    } else {
      toast({ title: 'Could not submit report', description: res.error, variant: 'destructive' });
    }
  };

  return (
    <div>
      <PageHeader eyebrow="Worker" title="Messages" description="In-app chat opens after shortlisting or accepted invite. Phone numbers remain protected." />
      {threadsSource.length === 0 && !threadSearch ? (
        <EmptyState icon={MessageSquare} title="No conversations yet" body="When an employer shortlists your application or schedules an interview, chat opens here." />
      ) : (
        <div className="grid overflow-hidden rounded-2xl border bg-card md:h-[580px] md:grid-cols-[290px_1fr]">
          <div className="border-b md:border-b-0 md:border-r flex flex-col">
            <div className="p-2.5 border-b">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={threadSearch}
                  onChange={(e) => setThreadSearch(e.target.value)}
                  placeholder="Search conversations..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
            </div>
            <ul className="overflow-y-auto flex-1">
              {threadsSource.map((t) => {
                const last = t.messages[t.messages.length - 1];
                const displayName = t.participant.startsWith('Hiring Team') ? t.participant : `Hiring Team — ${t.participant}`;
                return (
                  <li key={t.id}>
                    <button
                      onClick={() => setActiveId(t.id)}
                      className={cn('flex w-full gap-3 p-3.5 text-left transition-colors border-b last:border-b-0', t.id === currentActiveId ? 'bg-primary/8' : 'hover:bg-muted')}
                      data-testid={`button-thread-${t.id}`}
                    >
                      <Monogram name={t.participant} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold">{displayName}</span>
                        {t.job_title && <span className="block truncate text-[11px] text-primary font-medium">{t.job_title}</span>}
                        <span className="block truncate text-[11px] text-muted-foreground">{last?.text || 'Conversation opened'}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {thread && (
            <div className="flex min-h-[420px] flex-col">
              <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
                <div className="min-w-0">
                  <p className="font-semibold text-sm truncate">{thread.participant.startsWith('Hiring Team') ? thread.participant : `Hiring Team — ${thread.participant}`}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {thread.job_title ? `${thread.job_title} · ` : ''}{thread.role} · Phone numbers protected
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setReportOpen(true)} className="text-xs text-muted-foreground hover:text-destructive shrink-0">
                  <Flag className="mr-1 h-3.5 w-3.5" /> Report
                </Button>
              </div>
              <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
                {thread.messages.map((m) => (
                  <div key={m.id} className={cn('flex', m.from === 'me' && 'justify-end')}>
                    <div className={cn('max-w-[78%] rounded-2xl px-3.5 py-2 text-sm', m.from === 'me' ? 'rounded-br-sm bg-primary text-primary-foreground' : 'rounded-bl-sm bg-muted')}>
                      {m.text}
                      <span className={cn('mt-1 block font-mono text-[10px]', m.from === 'me' ? 'text-primary-foreground/65' : 'text-muted-foreground')}>{istStamp(m.at)}</span>
                    </div>
                  </div>
                ))}
                <div ref={endRef} />
              </div>
              {mobileUnverified && (
                <div className="border-t bg-amber-500/10 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2" data-testid="banner-messages-verify-mobile">
                  <span className="text-amber-900 font-medium">Verify your +91 mobile number before sending new messages. Existing chat history remains readable.</span>
                  <Link href="/verify-mobile?next=%2Fmessages" className="font-semibold text-primary underline">Verify Mobile</Link>
                </div>
              )}
              <form onSubmit={send} className="flex items-center gap-2 border-t p-3">
                <Input
                  value={text}
                  onChange={(e) => { setText(e.target.value); setSendFailed(false); }}
                  placeholder="Type a message (never share phone, OTP, or fee payments)"
                  aria-label="Message"
                  maxLength={600}
                  data-testid="input-message"
                />
                {sendFailed && (
                  <Button type="button" variant="outline" size="sm" onClick={() => send()}>
                    <RotateCcw className="h-3.5 w-3.5 mr-1" /> Retry
                  </Button>
                )}
                <Button type="submit" disabled={!text.trim()} aria-label="Send" data-testid="button-send"><Send className="h-4 w-4" /></Button>
              </form>
            </div>
          )}
        </div>
      )}

      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Report Employer or Chat Message</DialogTitle>
            <DialogDescription>Immediately alerts Trust &amp; Safety if a recruiter asked for money, documents, or harassed you.</DialogDescription>
          </DialogHeader>
          <form onSubmit={submitChatReport} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>Reason</Label>
              <Select value={reportReason} onValueChange={setReportReason}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="fee_asked">Asked for deposit / registration fee</SelectItem>
                  <SelectItem value="harassment">Abuse / inappropriate behaviour</SelectItem>
                  <SelectItem value="fake_job">Fake / scam job offer</SelectItem>
                  <SelectItem value="other">Other concern</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>What happened? (min 10 characters)</Label>
              <Textarea rows={3} value={reportDetails} onChange={(e) => setReportDetails(e.target.value)} required />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setReportOpen(false)}>Cancel</Button>
              <Button type="submit" variant="destructive" disabled={reportDetails.trim().length < 10}>Submit Report</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function Notifications() {
  const { state, actions } = usePilot();
  const { session } = useSession();
  const queryClient = useQueryClient();
  const [liveNotices, setLiveNotices] = useState<Notice[] | null>(null);

  const refreshNotices = () => {
    if (liveMode && session) {
      getLiveNotifications().then(setLiveNotices);
      queryClient.invalidateQueries({ queryKey: ['notifications-list', session.user?.id] });
    }
  };

  useEffect(() => {
    refreshNotices();
  }, [session]);

  const noticesSource = (liveMode && session) ? (liveNotices ?? []) : state.notifications;
  const unread = noticesSource.filter((n) => !n.read).length;

  const handleMarkRead = async (id: string) => {
    if (liveMode && session) {
      await markLiveNotificationRead(id);
      refreshNotices();
      return;
    }
    actions.markNotice(id);
  };

  const handleMarkAll = async () => {
    if (liveMode && session) {
      await markAllLiveNotificationsRead();
      refreshNotices();
      return;
    }
    actions.markAllNotices();
  };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow="Worker"
        title="Notifications"
        description={`${unread} unread`}
        actions={
          <Button variant="outline" size="sm" onClick={handleMarkAll} disabled={unread === 0} data-testid="button-mark-all">
            <CheckCheck className="mr-1.5 h-4 w-4" /> Mark all read
          </Button>
        }
      />
      {noticesSource.length === 0 ? (
        <EmptyState icon={Bell} title="All caught up" body="Application stage changes, interview schedules, and recruiter messages land here." />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {noticesSource.map((n) => (
            <li key={n.id} className={cn('flex items-start gap-3 p-4', !n.read && 'bg-primary/5')} data-testid={`row-notification-${n.id}`}>
              <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.read ? 'bg-muted' : 'bg-primary')} />
              <div className="flex-1">
                <p className="font-semibold text-sm">{n.title}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{n.body}</p>
                <p className="mt-1 font-mono text-[10px] text-muted-foreground">{ago(n.at)}</p>
              </div>
              <div className="flex flex-col items-end gap-1">
                {n.href && <Link href={n.href} onClick={() => handleMarkRead(n.id)} className="text-xs font-semibold text-primary underline">Open</Link>}
                {!n.read && <button onClick={() => handleMarkRead(n.id)} className="text-[11px] text-muted-foreground hover:underline" data-testid={`button-read-${n.id}`}>Mark read</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const profileSchema = z.object({
  first_name: z
    .string()
    .trim()
    .min(2, 'At least 2 characters')
    .max(60, 'Max 60 characters')
    .regex(/^[\p{L}\p{M}\s.'-]+$/u, 'Letters only'),
  city: z.string().min(1, 'Choose a city'),
  area: z.string().min(1, 'Choose an area'),
  experience: z.string().min(1, 'Choose experience'),
  vehicle: z.string().min(1, 'Choose vehicle'),
  own_vehicle: z.boolean(),
  has_driving_licence: z.boolean(),
  available: z.boolean(),
  discoverable: z.boolean(),
  employment_preference: z.string().optional(),
  shift_preference: z.string().optional(),
  joining_availability: z.enum(['immediate', 'within_7_days', 'within_15_days', 'within_30_days']).optional(),
  expected_earnings_inr: z.coerce.number().optional(),
});
type ProfileForm = z.infer<typeof profileSchema>;

export function Profile() {
  const { state, actions } = usePilot();
  const { session } = useSession();
  const { roleStatus, refreshRole } = useAuth();
  const [, navigate] = useLocation();
  const { lang } = useI18n();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [loadedProfile, setLoadedProfile] = useState<WorkerProfile>(state.profile);
  const [prefCats, setPrefCats] = useState<string[]>(state.profile.preferred_categories ?? ['ecommerce_delivery']);

  const form = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      ...state.profile,
      has_driving_licence: state.profile.has_driving_licence ?? true,
      employment_preference: state.profile.employment_preference ?? 'full_time',
      shift_preference: state.profile.shift_preference ?? 'Day (9 AM – 6 PM)',
      joining_availability: state.profile.joining_availability ?? 'immediate',
      expected_earnings_inr: state.profile.expected_earnings_inr ?? 18000,
    },
  });

  const city = form.watch('city');
  const live = form.watch();
  const prog = profileProgress({ ...loadedProfile, ...live, preferred_categories: prefCats });
  const areas = useMemo(() => getLocalitiesForCity(city), [city]);

  useEffect(() => {
    if (liveMode && session) {
      getLiveWorkerProfile().then((p) => {
        if (!p) return;
        const normalized: ProfileForm = {
          first_name: p.full_name || p.first_name || '',
          city: p.city || 'Delhi NCR',
          area: p.area || '',
          experience: p.experience || 'Fresher',
          vehicle: p.vehicle || 'Two-wheeler',
          own_vehicle: p.own_vehicle ?? false,
          has_driving_licence: p.has_driving_licence ?? false,
          available: p.available ?? true,
          discoverable: p.discoverable ?? false,
          employment_preference: p.employment_preference || 'full_time',
          shift_preference: p.shift_preference || 'Day (9 AM – 6 PM)',
          joining_availability: p.joining_availability || 'immediate',
          expected_earnings_inr: p.expected_earnings_inr ?? 18000,
        };
        setLoadedProfile(p);
        if (p.preferred_categories?.length) setPrefCats(p.preferred_categories);
        form.reset(normalized);
      });
    }
  }, [session?.user?.id]);

  const onSubmit = async (v: ProfileForm) => {
    const payload: Partial<WorkerProfile> = {
      ...v,
      state_name: getStateForCity(v.city),
      preferred_categories: prefCats,
      expected_earnings_period: 'monthly',
    };
    if (liveMode && session) {
      if (v.discoverable && !roleStatus.isAdmin && !roleStatus.phoneVerified) {
        toast({ title: 'Mobile verification required', description: 'Verify your +91 mobile number via SMS OTP before enabling employer discoverability.' });
        navigate('/verify-mobile?next=%2Fprofile');
        return;
      }
      const res = await saveLiveWorkerProfileV2(payload);
      if (res.ok) {
        setLoadedProfile((prev) => ({ ...prev, ...payload, full_name: v.first_name }));
        actions.updateProfile(payload);
        form.reset(v);
        queryClient.invalidateQueries({ queryKey: ['worker-profile', session.user?.id] });
        queryClient.invalidateQueries({ queryKey: ['live-candidates'] });
        await refreshRole();
        toast({ title: 'Profile saved', description: 'Your delivery worker profile is updated.' });
      } else {
        toast({ title: 'Failed to save profile', description: res.error, variant: 'destructive' });
      }
      return;
    }
    setLoadedProfile((prev) => ({ ...prev, ...payload }));
    actions.updateProfile(payload);
    form.reset(v);
    toast({ title: 'Profile updated', description: 'Changes saved on this device.' });
  };

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader eyebrow="Worker" title="Your Delivery Profile" description="Only your display name, locality, experience, vehicle, and licence eligibility are shared. Phone numbers remain private." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5 rounded-2xl border bg-card p-5 md:p-6 shadow-xs">
            <FormField control={form.control} name="first_name" render={({ field }) => (
              <FormItem><FormLabel>Display Name</FormLabel><FormControl><Input {...field} data-testid="input-first-name" /></FormControl><FormMessage /></FormItem>
            )} />

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField control={form.control} name="city" render={({ field }) => (
                <FormItem><FormLabel>City / Metro Hub</FormLabel>
                  <Select value={field.value} onValueChange={(v) => { field.onChange(v); form.setValue('area', getLocalitiesForCity(v)[0] || ''); }}>
                    <FormControl><SelectTrigger data-testid="select-profile-city"><SelectValue placeholder="Choose" /></SelectTrigger></FormControl>
                    <SelectContent>{ALL_CITIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                  </Select><FormMessage /></FormItem>
              )} />

              <FormField control={form.control} name="area" render={({ field }) => (
                <FormItem><FormLabel>Locality / Area</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger data-testid="select-profile-area"><SelectValue placeholder="Choose" /></SelectTrigger></FormControl>
                    <SelectContent>{areas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent>
                  </Select><FormMessage /></FormItem>
              )} />

              <FormField control={form.control} name="experience" render={({ field }) => (
                <FormItem><FormLabel>Experience</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger data-testid="select-profile-experience"><SelectValue placeholder="Choose" /></SelectTrigger></FormControl>
                    <SelectContent>{EXPERIENCE.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent>
                  </Select><FormMessage /></FormItem>
              )} />

              <FormField control={form.control} name="vehicle" render={({ field }) => (
                <FormItem><FormLabel>Vehicle You Operate</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger data-testid="select-profile-vehicle"><SelectValue placeholder="Choose" /></SelectTrigger></FormControl>
                    <SelectContent>{VEHICLES.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}</SelectContent>
                  </Select><FormMessage /></FormItem>
              )} />

              <FormField control={form.control} name="employment_preference" render={({ field }) => (
                <FormItem><FormLabel>Preferred Employment</FormLabel>
                  <Select value={field.value || 'full_time'} onValueChange={field.onChange}>
                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                    <SelectContent>{EMPLOYMENT_TYPES.map((t) => <SelectItem key={t.code} value={t.code}>{lang === 'hi' ? t.labelHi : t.label}</SelectItem>)}</SelectContent>
                  </Select><FormMessage /></FormItem>
              )} />

              <FormField control={form.control} name="expected_earnings_inr" render={({ field }) => (
                <FormItem><FormLabel>Expected Monthly Earnings (₹)</FormLabel>
                  <FormControl><Input type="number" min={1000} step={500} {...field} /></FormControl><FormMessage /></FormItem>
              )} />
            </div>

            <div>
              <Label className="mb-2 block text-xs font-semibold">Preferred Delivery Categories</Label>
              <div className="flex flex-wrap gap-1.5">
                {DELIVERY_CATEGORIES.map((c) => {
                  const active = prefCats.includes(c.code);
                  return (
                    <button
                      key={c.code}
                      type="button"
                      onClick={() =>
                        setPrefCats((prev) =>
                          prev.includes(c.code)
                            ? prev.length > 1
                              ? prev.filter((x) => x !== c.code)
                              : prev
                            : [...prev, c.code]
                        )
                      }
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-[11px] font-medium',
                        active ? 'border-primary bg-primary/10 text-primary font-semibold' : 'bg-background hover:bg-muted'
                      )}
                    >
                      {deliveryCategoryLabel(c.code, lang)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              <FormField control={form.control} name="own_vehicle" render={({ field }) => (
                <FormItem className="flex items-center justify-between gap-4 rounded-lg border p-3">
                  <div><FormLabel>I own this vehicle</FormLabel></div>
                  <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} data-testid="switch-own_vehicle" /></FormControl>
                </FormItem>
              )} />

              <FormField control={form.control} name="has_driving_licence" render={({ field }) => (
                <FormItem className="flex items-center justify-between gap-4 rounded-lg border p-3">
                  <div><FormLabel>Valid Indian Driving Licence</FormLabel><FormDescription>Boolean eligibility only — no DL numbers collected.</FormDescription></div>
                  <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                </FormItem>
              )} />

              <FormField control={form.control} name="available" render={({ field }) => (
                <FormItem className="flex items-center justify-between gap-4 rounded-lg border p-3">
                  <div><FormLabel>Available to start immediately</FormLabel></div>
                  <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} data-testid="switch-available" /></FormControl>
                </FormItem>
              )} />

              <FormField control={form.control} name="discoverable" render={({ field }) => (
                <FormItem className={cn('flex items-center justify-between gap-4 rounded-lg border-2 p-4', field.value ? 'border-signal/40 bg-signal/5' : 'border-dashed')}>
                  <div>
                    <FormLabel className="flex items-center gap-2">
                      {field.value ? <Eye className="h-4 w-4 text-signal" /> : <EyeOff className="h-4 w-4" />}
                      Let verified employers find me
                    </FormLabel>
                    <FormDescription>
                      Off by default. Verified employers see an anonymised card (Area, Experience, Vehicle), never your phone number.
                      {liveMode && session && !roleStatus.isAdmin && !roleStatus.phoneVerified && (
                        <> <Link href="/verify-mobile?next=%2Fprofile" className="font-semibold text-primary underline">Verify mobile first</Link> to enable discoverability.</>
                      )}
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={(next) => {
                        if (next && liveMode && session && !roleStatus.isAdmin && !roleStatus.phoneVerified) {
                          toast({ title: 'Mobile verification required', description: 'Verify your mobile number via SMS OTP to enable discoverability.' });
                          navigate('/verify-mobile?next=%2Fprofile');
                          return;
                        }
                        field.onChange(next);
                      }}
                      data-testid="switch-discoverable"
                    />
                  </FormControl>
                </FormItem>
              )} />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => form.reset()} disabled={!form.formState.isDirty}>Discard</Button>
              <Button type="submit" data-testid="button-save-profile">Save profile</Button>
            </div>
          </form>
        </Form>

        <aside className="space-y-4">
          <div className="rounded-2xl bg-sidebar p-5 text-sidebar-foreground shadow-sm">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/70">Profile strength</p>
            <p className="font-display text-4xl font-extrabold text-accent mt-1" data-testid="text-profile-progress">{prog.pct}%</p>
            <div className="mt-2"><Meter value={prog.pct} max={100} tone="signal" /></div>
            <ul className="mt-4 space-y-1.5 text-xs">
              {prog.checks.map((c) => (
                <li key={c.label} className={cn('flex items-center gap-2', !c.done && 'text-sidebar-foreground/50')}>
                  <Check className={cn('h-3.5 w-3.5', c.done ? 'text-accent' : 'opacity-30')} />{c.label}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border bg-card p-5 text-xs space-y-2 shadow-xs">
            <p className="flex items-center gap-1.5 font-bold text-sm"><Lock className="h-4 w-4 text-primary" /> Consent-Gated Preview</p>
            <p className="text-muted-foreground">
              {live.discoverable
                ? 'Verified employers currently see:'
                : 'Profile discoverability is OFF. Only employers you apply to see:'}
            </p>
            <div className="rounded-lg bg-muted/50 p-3 space-y-1">
              <p className="font-semibold text-foreground">{live.first_name || 'First name'}</p>
              <p className="text-muted-foreground">{live.area || 'Area'}, {live.city || 'City'}</p>
              <p className="text-muted-foreground">{live.experience || 'Experience'} · {live.vehicle || 'Vehicle'} · {live.has_driving_licence ? 'Valid DL' : 'No DL'}</p>
            </div>
            <p className="flex items-center gap-1 text-signal font-medium">
              <ShieldCheck className="h-3.5 w-3.5" /> Phone &amp; email always hidden.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

export function SettingsPage() {
  const { state, actions } = usePilot();
  const { session, user, roleStatus, refreshRole, logout } = useAuth();
  const [, navigate] = useLocation();
  const { lang, setLang, t } = useI18n();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [discoverBusy, setDiscoverBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [caps, setCaps] = useState<AuthCapabilities | null>(null);
  const [linkPhoneOpen, setLinkPhoneOpen] = useState(false);
  const [linkPhoneError, setLinkPhoneError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAuthCapabilities().then((res) => {
      if (active) setCaps(res);
    });
    return () => {
      active = false;
    };
  }, []);

  const { data: liveWorkerProfile, isLoading: liveProfileLoading } = useQuery({
    queryKey: ['worker-profile', user?.id],
    enabled: Boolean(liveMode && session && user?.id),
    queryFn: () => getLiveWorkerProfile(),
    staleTime: 60_000,
  });

  const identity = resolveAccountIdentity({
    user,
    roleStatus: liveWorkerProfile ? { ...roleStatus, workerProfile: liveWorkerProfile } : roleStatus,
    lang,
  });

  const isDiscoverable = liveMode && session
    ? Boolean(liveWorkerProfile?.discoverable)
    : Boolean(state.profile.discoverable);

  const handleToggleDiscoverability = async (next: boolean) => {
    if (liveMode && session) {
      if (next && !roleStatus.isAdmin && !roleStatus.phoneVerified) {
        toast({ title: 'Mobile verification required', description: 'Please verify your +91 mobile number via SMS OTP before turning on discoverability.' });
        navigate('/verify-mobile?next=%2Fsettings');
        return;
      }
      setDiscoverBusy(true);
      const res = await setLiveWorkerDiscoverability(next);
      setDiscoverBusy(false);
      if (!res.ok) {
        toast({ title: 'Could not update discoverability', description: res.error, variant: 'destructive' });
        return;
      }
      queryClient.invalidateQueries({ queryKey: ['worker-profile', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['live-candidates'] });
      toast({ title: next ? 'Discoverability enabled' : 'Discoverability disabled' });
      return;
    }
    actions.updateProfile({ discoverable: next });
    toast({ title: next ? 'Discoverability enabled' : 'Discoverability disabled' });
  };

  const handleRequestExport = async () => {
    setExportBusy(true);
    const res = await submitLiveWorkerAccountRequest(
      'data_export',
      `User ${user?.email ?? ''} requested personal data summary under DPDP Act 2023.`
    );
    setExportBusy(false);
    if (res.ok) {
      toast({ title: 'Data export request logged', description: 'Your DPDP personal data export request has been recorded.' });
    } else {
      toast({ title: 'Could not log data export', description: res.error, variant: 'destructive' });
    }
  };

  const handleRequestDeletion = async () => {
    if (liveMode && user) {
      const res = await submitLiveWorkerAccountRequest(
        'account_deletion',
        `User ${user.email} (ID: ${user.id}) formally requested account and personal data erasure under DPDP Act 2023.`
      );
      if (!res.ok) {
        toast({
          title: 'Deletion request failed',
          description: res.error || 'Please use Support to file an erasure request.',
          variant: 'destructive',
        });
        return;
      }
    }
    actions.reset();
    toast({
      title: 'Deletion request received',
      description: 'Your data erasure request has been recorded under DPDP Act 2023. Signing out...',
    });
    setTimeout(() => { logout(); }, 1500);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader eyebrow="Worker" title="Settings & Privacy" description="Manage language preferences, discoverability consent, and DPDP Act 2023 data rights." />

      {session && (
        <section className="rounded-2xl border bg-card p-5">
          <div className="flex items-center gap-3">
            {identity.avatarUrl ? (
              <img src={identity.avatarUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover border" />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                {identity.initials}
              </div>
            )}
            <div className="min-w-0">
              <p className="font-bold text-sm truncate" data-testid="text-settings-account-name">{identity.displayName}</p>
              <p className="text-xs text-muted-foreground">
                Verified Role: <span className="font-semibold text-foreground">{identity.roleSubtitle}</span>
              </p>
              {user?.email && (
                <p className="mt-0.5 text-[11px] text-muted-foreground truncate">Email: <span className="text-foreground">{user.email}</span></p>
              )}
              {roleStatus.phoneVerified && (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <p className="inline-flex items-center gap-1 rounded-full bg-signal/10 px-2 py-0.5 text-[11px] font-medium text-signal" data-testid="badge-mobile-verified">
                    <ShieldCheck className="h-3 w-3" /> {roleStatus.verifiedPhoneMasked || user?.phone} · {t('mobileVerifiedBadge')}
                  </p>
                  <Link href="/verify-mobile?change=1&next=%2Fsettings" className="text-[11px] font-semibold text-primary hover:underline" data-testid="link-change-verified-mobile">
                    {t('changeMobileCta')}
                  </Link>
                </div>
              )}
            </div>
          </div>
          {!roleStatus.phoneVerified && (
            <div className="mt-4 rounded-xl border bg-muted/30 p-3.5 space-y-3" data-testid="section-link-mobile">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-foreground">{t('linkMobileTitle')}</p>
                  <p className="text-[11px] text-muted-foreground">{t('linkMobileDesc')}</p>
                </div>
                {caps?.phoneAuthEnabled ? !linkPhoneOpen && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setLinkPhoneError(null);
                      setLinkPhoneOpen(true);
                    }}
                    className="text-xs"
                    data-testid="button-open-link-mobile"
                  >
                    {t('linkMobileCta')}
                  </Button>
                ) : (
                  <Link href="/verify-mobile?next=%2Fsettings" className="text-xs font-semibold text-primary underline">
                    {t('verifyMobileActionCta')}
                  </Link>
                )}
              </div>
              {caps?.phoneAuthEnabled && linkPhoneOpen && (
                <div className="space-y-2">
                  {linkPhoneError && (
                    <p className="rounded-md border border-destructive/30 bg-destructive/10 p-2 text-xs text-destructive" role="alert">
                      {linkPhoneError}
                    </p>
                  )}
                  <MobileOtpForm
                    mode="link"
                    resendCooldownSeconds={caps.resendCooldownSeconds}
                    onError={setLinkPhoneError}
                    onSuccess={async () => {
                      setLinkPhoneOpen(false);
                      setLinkPhoneError(null);
                      await getSupabase()?.auth.refreshSession().catch(() => undefined);
                      await refreshRole();
                      queryClient.invalidateQueries({ queryKey: ['worker-profile', user?.id] });
                      toast({ title: t('mobileVerifiedBadge'), description: 'Your mobile number is now verified and linked to your account.' });
                    }}
                  />
                </div>
              )}
            </div>
          )}
          <div className="mt-4 pt-4 border-t flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">Signed in to FleetWala secure session.</p>
            <Button
              variant="outline"
              size="sm"
              onClick={logout}
              className="gap-1.5 text-xs text-destructive hover:bg-destructive/10 hover:border-destructive/30"
              data-testid="button-settings-logout"
            >
              <LogOut className="h-3.5 w-3.5" /> Log out
            </Button>
          </div>
        </section>
      )}

      <section className="divide-y rounded-2xl border bg-card">
        <Row title="Interface language (EN / हिन्दी)" body="Switch menus and key delivery labels between English and Hindi.">
          <Select value={lang} onValueChange={(v) => setLang(v as 'en' | 'hi')}>
            <SelectTrigger className="w-[140px] h-9 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="en">English</SelectItem>
              <SelectItem value="hi">हिन्दी (Hindi)</SelectItem>
            </SelectContent>
          </Select>
        </Row>
        <Row title="Profile discoverability" body="Allow verified employers to view your anonymized candidate card. Off by default.">
          <Switch
            checked={isDiscoverable}
            disabled={discoverBusy || (liveMode && Boolean(session) && liveProfileLoading)}
            onCheckedChange={handleToggleDiscoverability}
            data-testid="switch-discoverability"
          />
        </Row>
        <Row title="New delivery job alerts" body="Receive in-app notifications for fresh openings in your city & area.">
          <Switch checked={state.prefs.jobAlerts} onCheckedChange={(v) => actions.setPrefs({ jobAlerts: v })} data-testid="switch-job-alerts" />
        </Row>
        <Row title="Application & interview alerts" body="Receive alerts when an employer shortlists or schedules an interview.">
          <Switch checked={state.prefs.statusUpdates} onCheckedChange={(v) => actions.setPrefs({ statusUpdates: v })} data-testid="switch-status-updates" />
        </Row>
      </section>

      <section className="rounded-2xl border bg-card p-5">
        <h2 className="text-base font-bold text-foreground">DPDP Act 2023 Data Rights</h2>
        <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
          Request a copy of your personal profile &amp; application records, or request permanent account erasure.
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="outline" size="sm" disabled={exportBusy || !session} onClick={handleRequestExport} className="gap-1.5 text-xs">
            <Download className="h-3.5 w-3.5" /> {exportBusy ? 'Logging...' : 'Request data export'}
          </Button>

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1.5 text-xs text-destructive hover:bg-destructive/10" data-testid="button-request-deletion">
                <Trash2 className="h-3.5 w-3.5" /> Request account deletion
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Request Account Deletion?</AlertDialogTitle>
                <AlertDialogDescription className="text-xs leading-relaxed space-y-2">
                  <p>Under the Digital Personal Data Protection Act, 2023, you have the legal right to request erasure of your personal data.</p>
                  <p>This logs an audited erasure request and signs you out immediately.</p>
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleRequestDeletion} className="bg-destructive text-destructive-foreground hover:bg-destructive/90" data-testid="button-confirm-deletion">
                  Confirm deletion request
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </section>

      <section className="flex flex-wrap gap-4 text-xs text-muted-foreground pt-2">
        <Link href="/terms" className="hover:underline">Terms of Service</Link>
        <Link href="/privacy" className="hover:underline">Privacy Policy</Link>
        <Link href="/support" className="hover:underline">Grievance &amp; Support</Link>
        <Link href="/help" className="hover:underline">Help Center</Link>
      </section>
    </div>
  );
}

function Row({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 p-4">
      <div><p className="font-semibold text-sm">{title}</p><p className="text-xs text-muted-foreground">{body}</p></div>{children}
    </div>
  );
}

const ticketSchema = z.object({
  topic: z.string().min(1, 'Choose a topic'),
  subject: z.string().trim().min(5, 'A few more words please').max(80),
  body: z.string().trim().min(10, 'Tell us a little more').max(800),
});
type TicketForm = z.infer<typeof ticketSchema>;

export function Support() {
  const { state, actions } = usePilot();
  const { session } = useSession();
  const { toast } = useToast();
  const form = useForm<TicketForm>({ resolver: zodResolver(ticketSchema), defaultValues: { topic: '', subject: '', body: '' } });
  const mine = state.tickets.filter((t) => t.from === 'worker');

  const onSubmit = async (v: TicketForm) => {
    if (liveMode && session) {
      const res = await submitLiveSupportTicket(`[${v.topic}] ${v.subject}`, v.body);
      if (!res.ok) {
        toast({ title: 'Could not submit ticket', description: res.error, variant: 'destructive' });
        return;
      }
      form.reset();
      toast({ title: 'Support ticket submitted', description: 'Trust & Safety will respond cleanly.' });
      return;
    }
    actions.createTicket({ ...v, from: 'worker' });
    form.reset();
    toast({ title: 'Support ticket submitted', description: 'Our support team will review your ticket within 24 hours.' });
  };

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader eyebrow="Worker" title="Help & safety" description="Answers to common questions, and direct reporting for any fee demand or safety concern." />
      <div className="mb-6 flex items-start gap-3 rounded-2xl border-2 border-amber-500/40 bg-amber-500/5 p-5">
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div>
          <p className="font-bold">Nobody should ask you for money to get a delivery job.</p>
          <p className="text-sm text-muted-foreground">Deposits, training charges, or &ldquo;registration fees&rdquo; are strictly banned. Report it below immediately.</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Accordion type="single" collapsible className="rounded-2xl border bg-card px-5">
          {[
            ['Who can see my phone number?', 'Employers never see your personal phone number in search or candidate previews. Chat happens inside FleetWala.'],
            ['Why is there a 20 applications per day limit?', 'FleetWala enforces a 20 applications/day (IST) limit so recruiters can genuinely review candidates faster and prevent spam.'],
            ['How does the 15 km radius matching work?', 'Jobs are matched by city and neighbourhood within ~15 km. Browser GPS is optional and never stored on servers.'],
            ['Are Aadhaar or PAN uploads required?', 'No. FleetWala never asks workers to upload Aadhaar, PAN, or driving licence numbers.'],
          ].map(([q, a], i) => (
            <AccordionItem key={q} value={`q${i}`}><AccordionTrigger className="text-left text-sm">{q}</AccordionTrigger><AccordionContent className="text-xs text-muted-foreground">{a}</AccordionContent></AccordionItem>
          ))}
        </Accordion>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 rounded-2xl border bg-card p-5">
            <h2 className="text-base font-bold">Contact support or raise grievance</h2>
            <FormField control={form.control} name="topic" render={({ field }) => (
              <FormItem><FormLabel>Topic</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl><SelectTrigger data-testid="select-ticket-topic"><SelectValue placeholder="Choose a topic" /></SelectTrigger></FormControl>
                  <SelectContent>{['Safety / Fee Demand', 'Application', 'Interview', 'Profile & Privacy', 'Other'].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="subject" render={({ field }) => (
              <FormItem><FormLabel>Subject</FormLabel><FormControl><Input {...field} data-testid="input-ticket-subject" /></FormControl><FormMessage /></FormItem>
            )} />
            <FormField control={form.control} name="body" render={({ field }) => (
              <FormItem><FormLabel>What happened?</FormLabel><FormControl><Textarea rows={4} {...field} data-testid="input-ticket-body" /></FormControl>
                <FormDescription>Do not include Aadhaar or personal phone numbers.</FormDescription><FormMessage /></FormItem>
            )} />
            <Button type="submit" className="w-full" data-testid="button-submit-ticket">Send to support</Button>
          </form>
        </Form>
      </div>

      {mine.length > 0 && (
        <div className="mt-6">
          <h2 className="mb-3 text-base font-bold">Your submitted tickets</h2>
          <ul className="divide-y rounded-xl border bg-card">
            {mine.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 p-4">
                <div><p className="font-medium text-sm">{t.subject}</p><p className="text-xs text-muted-foreground">{t.topic} · {ago(t.created_at)}</p></div>
                <StatusPill status={t.status} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
