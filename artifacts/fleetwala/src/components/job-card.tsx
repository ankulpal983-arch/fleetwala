import { Link, useLocation } from 'wouter';
import { BadgeCheck, Bookmark, BookmarkCheck, Bike, CheckCircle2, Clock, Fuel, IdCard, MapPin, ShieldCheck } from 'lucide-react';
import { Monogram, StatusPill } from '@/components/common';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ago, daysLeft, salaryRange } from '@/lib/format';
import { isLiveJob } from '@/lib/rules';
import { useSession } from '@/lib/supabase';
import { deliveryCategoryLabel, deliveryModeLabel, employmentTypeLabel } from '@/lib/taxonomy';
import { useI18n } from '@/lib/i18n';
import type { MatchResult } from '@/lib/matching';
import type { AppStatus, Job } from '@/lib/types';

export function JobCard({
  job,
  saved,
  onToggleSave,
  appStatus,
  matchResult,
  index = 0,
}: {
  job: Job;
  saved: boolean;
  onToggleSave: () => void;
  appStatus?: AppStatus;
  matchResult?: MatchResult | null;
  index?: number;
}) {
  const { lang, t } = useI18n();
  const [, navigate] = useLocation();
  const { session } = useSession();
  const left = daysLeft(job.expires_at);
  const live = isLiveJob(job);
  const compMode = job.compensation_mode ?? 'monthly';
  const alreadyApplied = Boolean(appStatus && appStatus !== 'withdrawn');

  let payText = salaryRange(job);
  let payUnit = t('perMonth');
  if (compMode === 'daily' && job.daily_pay_inr) {
    payText = `₹${job.daily_pay_inr.toLocaleString('en-IN')}`;
    payUnit = t('perDay');
  } else if (compMode === 'per_order' && job.per_order_pay_inr) {
    payText = `₹${job.per_order_pay_inr.toLocaleString('en-IN')}`;
    payUnit = t('perOrderVar');
  }

  const handleApplyClick = () => {
    if (!live) return;
    if (!session) {
      navigate(`/login?next=${encodeURIComponent(`/jobs/${job.id}?apply=1`)}`);
      return;
    }
    navigate(`/jobs/${job.id}?apply=1`);
  };

  return (
    <article
      className="rise group flex min-w-0 max-w-full flex-col justify-between overflow-hidden rounded-xl border bg-card p-4 shadow-xs transition-[box-shadow,border-color] duration-200 hover:border-primary/40 hover:shadow-md"
      style={{ animationDelay: `${Math.min(index, 8) * 35}ms` }}
      data-testid={`card-job-${job.id}`}
    >
      <div>
        <div className="flex items-start gap-3">
          <Monogram name={job.company} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded bg-primary/8 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                {deliveryCategoryLabel(job.delivery_category ?? job.category, lang)}
              </span>
              {job.employer_status === 'verified' && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-signal">
                  <BadgeCheck className="h-3 w-3 shrink-0" />
                  {t('verifiedEmployer')}
                </span>
              )}
            </div>
            <Link
              href={`/jobs/${job.id}`}
              className="mt-1 block font-display text-base font-bold leading-snug text-foreground hover:text-primary md:text-lg"
              data-testid={`link-job-${job.id}`}
            >
              {job.title}
            </Link>
            <p className="mt-0.5 truncate text-sm text-muted-foreground">{job.company}</p>
          </div>
          <button
            type="button"
            onClick={onToggleSave}
            aria-pressed={saved}
            aria-label={saved ? t('savedJob') : t('saveJob')}
            className={cn(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-muted',
              saved ? 'text-primary' : 'text-muted-foreground'
            )}
            data-testid={`button-save-${job.id}`}
          >
            {saved ? <BookmarkCheck className="h-5 w-5 fill-primary/15" /> : <Bookmark className="h-5 w-5" />}
          </button>
        </div>

        {/* Prominent Pay Clarity */}
        <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-display text-lg font-extrabold tracking-tight tabular-nums md:text-xl" data-testid={`text-salary-${job.id}`}>
            {payText}
            <span className="ml-1 text-xs font-medium text-muted-foreground">{payUnit}</span>
          </p>
          <div className="flex items-center gap-1.5">
            {matchResult && matchResult.score >= 55 && (
              <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-semibold',
                matchResult.eligible ? 'bg-signal/12 text-signal' : 'bg-amber-500/12 text-amber-800'
              )}>
                {matchResult.eligible
                  ? (lang === 'hi' ? `${matchResult.score}% मैच` : `${matchResult.score}% match`)
                  : (lang === 'hi' ? 'लाइसेंस जरूरी' : 'Licence needed')}
              </span>
            )}
            {appStatus && <StatusPill status={appStatus} />}
          </div>
        </div>

        <p className="mt-1 flex items-center gap-1 text-sm text-foreground/85">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="truncate">
            {job.area}, {job.city}{job.pincode ? ` · ${job.pincode}` : ''}
          </span>
        </p>

        {/* Compact Relevant Attributes (max 4 chips) */}
        <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
          <Chip><Clock className="h-3 w-3 shrink-0" />{employmentTypeLabel(job.employment_type, lang)}</Chip>
          <Chip>
            <Bike className="h-3 w-3 shrink-0" />
            {job.company_vehicle_provided ? t('companyVehicle') : deliveryModeLabel(job.delivery_mode ?? job.vehicle, lang)}
          </Chip>
          {(job.fuel_allowance || job.ev_charging_allowance) ? (
            <Chip tone="signal">
              <Fuel className="h-3 w-3 shrink-0" />
              {job.ev_charging_allowance ? t('evCharging') : t('fuelAllowance')}
            </Chip>
          ) : null}
          {!job.licence_required ? (
            <Chip tone="signal"><ShieldCheck className="h-3 w-3 shrink-0" />{t('noLicenceRequired')}</Chip>
          ) : (
            <Chip><IdCard className="h-3 w-3 shrink-0" />{t('dlRequired')}</Chip>
          )}
        </div>
      </div>

      {/* Meta & Clear Action Buttons */}
      <div className="mt-3.5 border-t border-dashed pt-3">
        <div className="mb-2.5 flex items-center justify-between font-mono text-[11px] text-muted-foreground">
          <span>{job.openings > 1 ? `${job.openings} ${t('openingsCount')} · ` : ''}{t('postedWord')} {ago(job.created_at)}</span>
          <span className={cn(left <= 4 && 'font-bold text-amber-700')}>
            {left > 0 ? `${left}${t('daysLeftWord')}` : t('expiredWord')}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Link
            href={`/jobs/${job.id}`}
            className="inline-flex h-9 items-center justify-center rounded-md border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted whitespace-nowrap"
            data-testid={`button-view-details-${job.id}`}
          >
            {t('viewDetails')}
          </Link>

          {alreadyApplied ? (
            <Link
              href="/applications"
              className="inline-flex h-9 items-center justify-center gap-1 rounded-md bg-signal/15 px-3 text-xs font-semibold text-signal hover:bg-signal/20 whitespace-nowrap"
              data-testid={`button-applied-${job.id}`}
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              {t('viewApplication')}
            </Link>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={!live}
              onClick={handleApplyClick}
              className="h-9 w-full text-xs font-semibold whitespace-nowrap"
              data-testid={`button-apply-card-${job.id}`}
            >
              {live ? t('applyNow') : t('closedJob')}
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

function Chip({ children, tone }: { children: React.ReactNode; tone?: 'signal' }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md px-2 py-1', tone === 'signal' ? 'bg-signal/10 text-signal font-medium' : 'bg-muted text-foreground/80')}>
      {children}
    </span>
  );
}
