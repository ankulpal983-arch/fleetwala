import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { hashNum, initials } from '@/lib/format';
import { useI18n } from '@/lib/i18n';
import type { AppStatus, JobStatus, TicketStatus, EmployerStatus } from '@/lib/types';
import { liveMode } from '@/lib/supabase';

const STRIPS = ['bg-primary', 'bg-signal', 'bg-chart-4', 'bg-tarmac'];

export function Monogram({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const strip = STRIPS[hashNum(name) % STRIPS.length];
  const dims = size === 'lg' ? 'h-16 w-[5.5rem] text-xl' : size === 'sm' ? 'h-9 w-12 text-xs' : 'h-12 w-16 text-base';
  return (
    <div aria-hidden className={cn('flex shrink-0 overflow-hidden rounded-md border border-border bg-primary/8 shadow-xs', dims)}>
      <div className={cn('w-2', strip)} />
      <div className="flex flex-1 items-center justify-center font-mono font-bold tracking-wider text-foreground">
        {initials(name)}
      </div>
    </div>
  );
}

export function SampleTag(_props: { className?: string }) {
  if (liveMode) return null;
  return null;
}

const TONES: Record<string, string> = {
  draft: 'bg-muted text-muted-foreground border-border',
  pending: 'bg-amber-500/12 text-amber-800 border-amber-500/35',
  info_required: 'bg-amber-500/12 text-amber-800 border-amber-500/35',
  approved: 'bg-signal/12 text-signal border-signal/35',
  published: 'bg-signal/12 text-signal border-signal/35',
  paused: 'bg-amber-500/12 text-amber-800 border-amber-500/35',
  closed: 'bg-foreground/8 text-foreground/70 border-foreground/15',
  applied: 'bg-primary/10 text-primary border-primary/25',
  viewed: 'bg-sky-500/12 text-sky-800 border-sky-500/30',
  reviewing: 'bg-sky-500/12 text-sky-800 border-sky-500/30',
  shortlisted: 'bg-amber-500/14 text-amber-800 border-amber-500/40',
  interview_scheduled: 'bg-indigo-500/12 text-indigo-800 border-indigo-500/35',
  scheduled: 'bg-indigo-500/12 text-indigo-800 border-indigo-500/35',
  accepted: 'bg-signal/15 text-signal border-signal/35',
  selected: 'bg-teal-500/15 text-teal-800 border-teal-500/40',
  hired: 'bg-signal/15 text-signal border-signal/40',
  joined: 'bg-emerald-600/15 text-emerald-800 border-emerald-600/40',
  completed: 'bg-signal/15 text-signal border-signal/40',
  rejected: 'bg-destructive/10 text-destructive border-destructive/25',
  declined: 'bg-destructive/10 text-destructive border-destructive/25',
  cancelled: 'bg-muted text-muted-foreground border-border',
  no_show: 'bg-destructive/10 text-destructive border-destructive/25',
  reschedule_requested: 'bg-amber-500/12 text-amber-800 border-amber-500/35',
  rescheduled: 'bg-indigo-500/12 text-indigo-800 border-indigo-500/35',
  withdrawn: 'bg-muted text-muted-foreground border-border',
  open: 'bg-amber-500/12 text-amber-800 border-amber-500/35',
  in_progress: 'bg-primary/10 text-primary border-primary/25',
  resolved: 'bg-signal/12 text-signal border-signal/35',
  verified: 'bg-signal/12 text-signal border-signal/35',
  unverified: 'bg-amber-500/12 text-amber-800 border-amber-500/35',
  suspended: 'bg-destructive/10 text-destructive border-destructive/25',
  active: 'bg-signal/12 text-signal border-signal/35',
  invited: 'bg-amber-500/12 text-amber-800 border-amber-500/35',
};

const LABELS: Record<string, string> = {
  viewed: 'Under review',
  reviewing: 'Under review',
  interview_scheduled: 'Interview scheduled',
  reschedule_requested: 'Reschedule requested',
  info_required: 'Info required',
  rejected: 'Not selected',
  no_show: 'No-show',
};

const HI_LABELS: Record<string, string> = {
  applied: 'आवेदन किया',
  viewed: 'समीक्षा में',
  reviewing: 'समीक्षा में',
  shortlisted: 'शॉर्टलिस्ट',
  interview_scheduled: 'इंटरव्यू तय',
  selected: 'चयनित',
  hired: 'हायर्ड',
  joined: 'जॉइन किया',
  rejected: 'चयन नहीं हुआ',
  withdrawn: 'वापस लिया',
};

export function StatusPill({ status, testId }: { status: JobStatus | AppStatus | TicketStatus | EmployerStatus | string; testId?: string }) {
  const { lang } = useI18n();
  const label = lang === 'hi' && HI_LABELS[status]
    ? HI_LABELS[status]
    : (LABELS[status] ?? status.replace(/_/g, ' '));
  return (
    <span data-testid={testId} className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize', TONES[status] ?? TONES.draft)}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {label}
    </span>
  );
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="rise mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div>
        {eyebrow && <p className="mb-1 font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{eyebrow}</p>}
        <h1 className="text-2xl font-extrabold leading-tight tracking-tight md:text-3xl" data-testid="text-page-title">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, body, action }: { icon: LucideIcon; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="rise flex flex-col items-center rounded-xl border border-dashed border-border bg-card px-6 py-12 text-center" data-testid="state-empty">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Icon className="h-6 w-6" />
      </div>
      <h3 className="text-base font-bold">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">{body}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ title, body, onRetry }: { title: string; body: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="font-semibold text-destructive">{title}</p>
        <p className="text-sm text-muted-foreground">{body}</p>
      </div>
      <Button variant="outline" size="sm" onClick={onRetry} data-testid="button-retry"><RotateCcw className="mr-1.5 h-4 w-4" />Retry</Button>
    </div>
  );
}

export function CardSkeleton() {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex gap-3">
        <Skeleton className="h-12 w-16" />
        <div className="flex-1 space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-3 w-1/3" /></div>
      </div>
      <Skeleton className="mt-4 h-6 w-1/2" />
      <div className="mt-3 flex gap-2"><Skeleton className="h-5 w-16" /><Skeleton className="h-5 w-20" /><Skeleton className="h-5 w-14" /></div>
    </div>
  );
}

export function Meter({ value, max, tone = 'primary' }: { value: number; max: number; tone?: 'primary' | 'plate' | 'signal' }) {
  const pct = Math.min(100, Math.round((value / Math.max(1, max)) * 100));
  const bg = tone === 'plate' ? 'bg-plate' : tone === 'signal' ? 'bg-signal' : 'bg-primary';
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={value} aria-valuemax={max} aria-valuemin={0}>
      <div className={cn('h-full origin-left rounded-full transition-transform duration-500', bg)} style={{ width: '100%', transform: `scaleX(${pct / 100})` }} />
    </div>
  );
}

export function Stat({ label, value, hint, testId }: { label: string; value: ReactNode; hint?: string; testId?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-extrabold tabular-nums md:text-3xl" data-testid={testId}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
