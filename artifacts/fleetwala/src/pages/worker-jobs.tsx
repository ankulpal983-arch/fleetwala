import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams, useSearch } from 'wouter';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, ArrowRight, BadgeCheck, Bike, Bookmark, BookmarkCheck,
  CheckCircle2, ChevronLeft, ChevronRight, Crosshair,
  Flag, Fuel, IdCard, LocateFixed, MapPin, Search, SearchX, ShieldAlert,
  ShieldCheck, SlidersHorizontal, Sparkles, WifiOff, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { JobCard } from '@/components/job-card';
import { CardSkeleton, EmptyState, ErrorState, Meter, Monogram, StatusPill } from '@/components/common';
import { DAILY_LIMIT, profileProgress, usePilot } from '@/lib/store';
import {
  DEFAULT_RADIUS_KM, defaultProfile, findNearestSupportedCity, isLiveJob, isValidCoordinate, istDay,
  liveJobs as filterLiveJobs,
} from '@/lib/rules';
import { ago, daysLeft, inr, istDate, salaryRange } from '@/lib/format';
import {
  ALL_CITIES, getLocalitiesForCity, loadSavedAnonLocation, normalizeCityAlias, saveAnonLocation,
} from '@/lib/locations';
import {
  DELIVERY_CATEGORIES, DELIVERY_MODES, EMPLOYMENT_TYPES,
  deliveryCategoryLabel, deliveryModeLabel, employmentTypeLabel,
} from '@/lib/taxonomy';
import { evaluateJobMatch, filterAndRankDeliveryJobs, type JobSortOrder } from '@/lib/matching';
import { useAuth } from '@/lib/auth-context';
import { resolveAccountIdentity } from '@/lib/identity';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Application, ScreeningAnswer } from '@/lib/types';
import { liveMode, useSession } from '@/lib/supabase';
import {
  applyToLiveJob, getLiveApplications, getLiveJobs, getLiveSavedJobs,
  getLiveWorkerDailyUsage, getLiveWorkerInterviews, getLiveWorkerProfile,
  isVerifiedMobileRequiredError, submitLiveSafetyReport, toggleLiveSavedJob,
} from '@/lib/repo';

type Sort = JobSortOrder;
const PAGE_SIZE = 12;

export function useWorkerLiveState() {
  const { state } = usePilot();
  const { session, user } = useSession();
  const activeLive = liveMode && Boolean(session && user?.id);
  const uid = user?.id ?? null;

  const { data: liveProfile, isLoading: profileLoading } = useQuery({
    queryKey: ['worker-profile', uid],
    enabled: activeLive,
    queryFn: () => getLiveWorkerProfile(),
    staleTime: 60_000,
  });

  const { data: liveApps } = useQuery({
    queryKey: ['worker-applications', uid],
    enabled: activeLive,
    queryFn: () => getLiveApplications(),
    staleTime: 30_000,
  });

  const { data: liveSaved } = useQuery({
    queryKey: ['worker-saved-jobs', uid],
    enabled: activeLive,
    queryFn: () => getLiveSavedJobs(),
    staleTime: 30_000,
  });

  const { data: liveDailyUsage } = useQuery({
    queryKey: ['worker-daily-usage', uid],
    enabled: activeLive,
    queryFn: () => getLiveWorkerDailyUsage(),
    staleTime: 30_000,
  });

  // Never expose hardcoded/fixture profile data when unauthenticated or while live profile loads
  const emptySafe = useMemo(() => defaultProfile(), []);
  const profile = activeLive ? (liveProfile ?? emptySafe) : (!liveMode && session ? state.profile : emptySafe);
  const applications = activeLive ? (liveApps ?? []) : (!liveMode && session ? state.applications : []);
  const savedIds = activeLive ? (liveSaved ?? []) : (!liveMode && session ? state.saved : []);

  const appsMap = useMemo(() => new Map<string, Application>(applications.map((a) => [a.job_id, a])), [applications]);
  const today = istDay(new Date().toISOString());
  const usageToday = activeLive
    ? (liveDailyUsage ?? 0)
    : (!liveMode && session
        ? state.applications.filter((a) => istDay(a.created_at) === today && a.status !== 'withdrawn').length
        : 0);

  const hasLiveProfile = Boolean(liveProfile);
  return { activeLive, hasLiveProfile, profileLoading, uid, profile, applications, appsMap, savedIds, usageToday };
}

/** Resolves effective selected city following explicit precedence:
 *  1) Current explicit search selection (URL ?city= or explicit 'All' clear)
 *  2) Saved Worker location preference (if authenticated)
 *  3) Previously selected anonymous location (if valid)
 *  4) No location selected ('')
 */
function resolveLocationSelection(
  urlCityParam: string | null,
  sessionActive: boolean,
  hasLiveProfile: boolean,
  workerCity: string | undefined
): string {
  if (urlCityParam !== null) {
    const trimmed = urlCityParam.trim();
    if (!trimmed || trimmed === 'All') return 'All';
    return normalizeCityAlias(trimmed) || trimmed;
  }
  if (sessionActive && hasLiveProfile && workerCity?.trim()) {
    return normalizeCityAlias(workerCity.trim()) || workerCity.trim();
  }
  if (!sessionActive) {
    const saved = loadSavedAnonLocation();
    if (saved?.city) return saved.city;
  }
  return '';
}

export function WorkerHome() {
  const [, navigate] = useLocation();
  const search = useSearch();
  const { state, actions, online } = usePilot();
  const { session, user } = useSession();
  const { roleStatus } = useAuth();
  const { lang, t } = useI18n();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const {
    activeLive, hasLiveProfile, profileLoading, uid, profile: p, applications, appsMap: myApps, savedIds, usageToday,
  } = useWorkerLiveState();
  const identity = resolveAccountIdentity({
    user,
    roleStatus: roleStatus.workerProfile ? roleStatus : { ...roleStatus, workerProfile: p },
    lang,
  });

  const urlParams = useMemo(() => new URLSearchParams(search), [search]);
  const urlCityParam = urlParams.get('city');
  const urlCatParam = urlParams.get('cat') ?? '';
  const urlEmpTypeParam = urlParams.get('empType') ?? '';
  const urlQParam = urlParams.get('q') ?? '';

  const activeCity = resolveLocationSelection(urlCityParam, Boolean(session), hasLiveProfile, p.city);
  const [quickQ, setQuickQ] = useState(urlQParam);
  const [gpsOpen, setGpsOpen] = useState(false);
  const [gpsNote, setGpsNote] = useState('');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    setQuickQ(urlQParam);
  }, [urlQParam]);

  const { data: liveJobsData, isLoading: jobsLoading, isError: jobsError, refetch: refetchJobs } = useQuery({
    queryKey: ['live-jobs'],
    enabled: liveMode,
    queryFn: () => getLiveJobs(),
    staleTime: 30_000,
  });

  const { data: liveInterviews = [] } = useQuery({
    queryKey: ['worker-interviews', uid],
    enabled: activeLive,
    queryFn: () => getLiveWorkerInterviews(),
    staleTime: 30_000,
  });

  const allLiveJobs = useMemo(
    () => (liveMode ? (liveJobsData ?? []) : filterLiveJobs(state.jobs)),
    [liveJobsData, state.jobs]
  );

  // Strict location/category/search filtering BEFORE ranking and slicing
  const filteredEntries = useMemo(() => {
    return filterAndRankDeliveryJobs(
      allLiveJobs,
      {
        q: urlQParam,
        city: activeCity && activeCity !== 'All' ? activeCity : undefined,
        cats: urlCatParam ? [urlCatParam] : [],
        empType: urlEmpTypeParam || 'any',
        sort: session && hasLiveProfile ? 'match' : 'newest',
        userCoords,
        radiusKm: DEFAULT_RADIUS_KM,
      },
      session && hasLiveProfile ? p : null
    );
  }, [allLiveJobs, urlQParam, activeCity, urlCatParam, urlEmpTypeParam, session, hasLiveProfile, p, userCoords]);

  const displayedEntries = filteredEntries.slice(0, 12);
  const hasSpecificLocation = Boolean(activeCity && activeCity !== 'All');
  const otherCityEntries = useMemo(() => {
    if (!hasSpecificLocation || filteredEntries.length > 0) return [];
    return filterAndRankDeliveryJobs(allLiveJobs, { sort: 'newest' }, null).slice(0, 3);
  }, [hasSpecificLocation, filteredEntries.length, allLiveJobs]);

  const updateHomeQuery = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    navigate(qs ? `/?${qs}` : '/');
  };

  const handleCitySelect = (nextCity: string) => {
    setUserCoords(null);
    if (!nextCity || nextCity === 'All') {
      if (!session) saveAnonLocation(null);
      updateHomeQuery({ city: 'All' });
      return;
    }
    const canonical = normalizeCityAlias(nextCity) || nextCity;
    if (!session) saveAnonLocation({ city: canonical });
    updateHomeQuery({ city: nextCity });
  };

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    updateHomeQuery({ q: quickQ.trim() || null });
  };

  const requestGps = () => {
    setGpsOpen(false);
    if (!('geolocation' in navigator)) {
      setGpsNote(t('gpsUnavailable'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!isValidCoordinate(pos.coords.latitude, pos.coords.longitude)) {
          setGpsNote(t('gpsUnverified'));
          return;
        }
        const matched = findNearestSupportedCity(pos.coords.latitude, pos.coords.longitude, 50);
        if (matched && matched.withinRadius) {
          setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          if (!session) saveAnonLocation({ city: matched.city });
          setGpsNote(
            lang === 'hi'
              ? `आपके नज़दीकी शहर से मिलान हुआ: ${matched.city}`
              : `Matched nearby hub city: ${matched.city} (coordinates not saved)`
          );
          updateHomeQuery({ city: matched.city });
        } else if (matched) {
          setGpsNote(t('gpsOutOfRange'));
        } else {
          setGpsNote(t('gpsOutOfRange'));
        }
      },
      () => setGpsNote(t('gpsDenied')),
      { timeout: 10000, maximumAge: 60000 }
    );
  };

  const prog = hasLiveProfile ? profileProgress(p) : { pct: 0, checks: [] };
  const activeCount = applications.filter((a) => !['rejected', 'withdrawn'].includes(a.status)).length;
  const pendingInterviews = liveInterviews.filter((i) => i.status === 'scheduled' || i.status === 'accepted');

  const countWord = hasSpecificLocation
    ? `${filteredEntries.length} ${filteredEntries.length === 1 ? t('jobInLabel') : t('jobsInLabel')}`
    : `${filteredEntries.length} ${filteredEntries.length === 1 ? t('jobAcrossIndiaLabel') : t('jobsAcrossIndiaLabel')}`;

  return (
    <div className="space-y-5">
      {/* Compact Location + Search Header Card (No oversized blue box; zero private stats when logged out) */}
      <section className="rise rounded-2xl border bg-card p-4 shadow-xs sm:p-5">
        {session && hasLiveProfile && !profileLoading && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div>
              <p className="text-xs font-semibold text-primary truncate max-w-[280px] sm:max-w-md" data-testid="text-worker-greeting">
                {t('namasteWord')}{!identity.isFallback ? `, ${identity.displayName}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {activeCount > 0 && (
                <Link href="/applications" className="rounded-full bg-primary/10 px-2.5 py-1 font-semibold text-primary hover:bg-primary/15">
                  {activeCount} {t('applicationsStat')}
                </Link>
              )}
              {pendingInterviews.length > 0 && (
                <Link href="/interviews" className="rounded-full bg-signal/12 px-2.5 py-1 font-semibold text-signal hover:bg-signal/20">
                  {pendingInterviews.length} {t('interviewsStat')}
                </Link>
              )}
              <span className="rounded-full border bg-muted/50 px-2.5 py-1 font-mono text-[11px] font-medium" data-testid="card-daily-usage">
                {t('appliedTodayStat')}: {usageToday}/{DAILY_LIMIT}
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-extrabold tracking-tight sm:text-2xl" data-testid="text-home-results-heading">
              {hasSpecificLocation ? (
                <>
                  {countWord} <span className="text-primary">{activeCity}</span>
                </>
              ) : activeCity === 'All' ? (
                <span>{countWord}</span>
              ) : (
                <span>{t('selectYourCity')}</span>
              )}
            </h1>
            {!hasSpecificLocation && activeCity !== 'All' && (
              <p className="mt-0.5 text-xs text-muted-foreground">{t('chooseCityOrArea')}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={hasSpecificLocation ? activeCity : 'All'}
              onValueChange={handleCitySelect}
            >
              <SelectTrigger className="h-9 w-auto min-w-[155px] gap-1.5 text-xs" data-testid="select-home-city">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                <SelectValue placeholder={t('selectYourCity')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">{t('allCities')}</SelectItem>
                {ALL_CITIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                {hasSpecificLocation && !ALL_CITIES.includes(activeCity) && (
                  <SelectItem value={activeCity}>{activeCity}</SelectItem>
                )}
              </SelectContent>
            </Select>

            {hasSpecificLocation && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => handleCitySelect('All')}
                className="h-9 px-2.5 text-xs"
                data-testid="button-clear-location"
              >
                <X className="mr-1 h-3.5 w-3.5" />
                {t('clearLocation')}
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setGpsOpen(true)}
              className="h-9 text-xs"
              data-testid="button-home-gps"
            >
              <LocateFixed className="mr-1.5 h-3.5 w-3.5 text-primary" />
              {t('useCurrentLocation')}
            </Button>
          </div>
        </div>

        {gpsNote && <p className="mt-2 text-xs font-medium text-primary" role="status">{gpsNote}</p>}

        {/* Quick Search Form */}
        <form onSubmit={handleQuickSearch} className="mt-3.5 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={quickQ}
              onChange={(e) => setQuickQ(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="h-10 bg-background pl-9 pr-8 text-sm"
              aria-label={t('searchPlaceholder')}
              data-testid="input-home-search"
            />
            {quickQ && (
              <button
                type="button"
                onClick={() => {
                  setQuickQ('');
                  updateHomeQuery({ q: null });
                }}
                aria-label={t('clearFilters')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <Button type="submit" className="h-10 px-5 text-sm font-semibold whitespace-nowrap" data-testid="button-home-search">
            {t('ctaFindJobs')} <ArrowRight className="ml-1.5 h-4 w-4" />
          </Button>
        </form>
      </section>

      {!online && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="status" data-testid="banner-offline">
          <WifiOff className="h-4 w-4 shrink-0 text-amber-600" />
          <span>{t('offlineMsg')}</span>
        </div>
      )}

      {/* Logged-out compact Sign-in CTA banner (replaces fake 67% / 0-value metrics) */}
      {!session && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-primary/5 px-4 py-3" data-testid="banner-anon-signin">
          <div className="min-w-0">
            <p className="text-xs font-bold text-foreground sm:text-sm">{t('anonBannerTitle')}</p>
            <p className="text-xs text-muted-foreground">{t('anonBannerBody')}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link href="/login" className="inline-flex h-9 items-center rounded-md border bg-card px-3 text-xs font-semibold hover:bg-muted whitespace-nowrap">
              {t('signIn')}
            </Link>
            <Link href="/signup?role=worker" className="inline-flex h-9 items-center rounded-md bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90 whitespace-nowrap">
              {t('register')}
            </Link>
          </div>
        </div>
      )}

      {/* Authenticated Worker Profile Completion Prompt (real profile fields only, never shown when >=100% or loading) */}
      {session && hasLiveProfile && !profileLoading && prog.pct < 100 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3" data-testid="card-profile-progress">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-xs font-bold">
                <span>{t('completeProfileTitle')}</span>
                <span className="font-mono text-primary">{prog.pct}%</span>
              </div>
              <div className="mt-1.5 max-w-xs"><Meter value={prog.pct} max={100} tone="signal" /></div>
            </div>
          </div>
          <Link href="/onboarding/worker" className="inline-flex h-9 shrink-0 items-center rounded-md bg-primary px-3.5 text-xs font-semibold text-primary-foreground whitespace-nowrap">
            {t('completeProfileBtn')}
          </Link>
        </div>
      )}

      {/* Quick Category Filter Pills */}
      <section>
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold sm:text-base">{t('categoriesTitle')}</h2>
          <Link
            href={hasSpecificLocation ? `/jobs?city=${encodeURIComponent(activeCity)}` : '/jobs'}
            className="text-xs font-semibold text-primary hover:underline whitespace-nowrap"
          >
            {t('filters')} →
          </Link>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {urlCatParam && (
            <button
              type="button"
              onClick={() => updateHomeQuery({ cat: null })}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
            >
              <span>{t('allCategories')}</span>
              <X className="h-3 w-3" />
            </button>
          )}
          {DELIVERY_CATEGORIES.slice(0, 8).map((c) => {
            const selected = urlCatParam === c.code;
            return (
              <button
                key={c.code}
                type="button"
                onClick={() => updateHomeQuery({ cat: selected ? null : c.code })}
                className={cn(
                  'shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                  selected ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:border-primary/40 hover:text-primary'
                )}
              >
                {lang === 'hi' ? c.labelHi : c.label}
              </button>
            );
          })}
        </div>
      </section>

      {/* Filtered Delivery Jobs Feed */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold sm:text-lg">
            {hasSpecificLocation
              ? `${filteredEntries.length} ${filteredEntries.length === 1 ? t('jobInLabel') : t('jobsInLabel')} ${activeCity}`
              : t('recentDeliveryJobs')}
          </h2>
          <Link
            href={hasSpecificLocation ? `/jobs?city=${encodeURIComponent(activeCity)}` : '/jobs'}
            className="inline-flex items-center gap-1 rounded-md border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted whitespace-nowrap"
          >
            {t('viewAllWord')} ({filteredEntries.length}) <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {liveMode && jobsLoading ? (
          <div className="grid gap-4 xl:grid-cols-2">{[0, 1, 2, 3].map((i) => <CardSkeleton key={i} />)}</div>
        ) : liveMode && jobsError ? (
          <ErrorState
            title={lang === 'hi' ? 'जॉब्स लोड नहीं हो सकीं' : 'Could not load delivery jobs'}
            body={lang === 'hi' ? 'कृपया इंटरनेट कनेक्शन जांचकर पुनः प्रयास करें।' : 'Please check your connection and try again.'}
            onRetry={() => refetchJobs()}
          />
        ) : displayedEntries.length === 0 ? (
          <div className="space-y-6">
            <EmptyState
              icon={SearchX}
              title={hasSpecificLocation || urlQParam || urlCatParam ? t('noJobsInAreaTitle') : t('noApprovedJobsTitle')}
              body={hasSpecificLocation || urlQParam || urlCatParam ? t('noJobsInAreaBody') : t('noApprovedJobsBody')}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setQuickQ('');
                      handleCitySelect('All');
                    }}
                    data-testid="button-show-all-india"
                  >
                    {t('viewAllCities')}
                  </Button>
                </div>
              }
            />

            {otherCityEntries.length > 0 && (
              <div className="rounded-2xl border bg-muted/20 p-4 sm:p-5" data-testid="section-other-cities">
                <h3 className="text-sm font-bold text-foreground">{t('otherCitiesHeading')}</h3>
                <p className="mt-0.5 text-xs text-muted-foreground">{t('otherCitiesNote')}</p>
                <div className="mt-4 grid gap-4 xl:grid-cols-2">
                  {otherCityEntries.map(({ job, match }, idx) => (
                    <JobCard
                      key={job.id}
                      job={job}
                      index={idx}
                      saved={savedIds.includes(job.id)}
                      appStatus={myApps.get(job.id)?.status}
                      matchResult={session ? match : null}
                      onToggleSave={async () => {
                        if (activeLive) {
                          const next = await toggleLiveSavedJob(job.id, savedIds.includes(job.id));
                          queryClient.invalidateQueries({ queryKey: ['worker-saved-jobs', uid] });
                          toast({ title: next ? t('savedJob') : t('removedFromSaved'), description: job.title });
                          return;
                        }
                        if (liveMode && !session) {
                          toast({ title: t('signInToSave'), description: t('signInToSaveDesc') });
                          return;
                        }
                        const s = actions.toggleSave(job.id);
                        toast({ title: s ? t('savedJob') : t('removedFromSaved'), description: job.title });
                      }}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {displayedEntries.map(({ job, match }, idx) => {
              const isSaved = savedIds.includes(job.id);
              return (
                <JobCard
                  key={job.id}
                  job={job}
                  index={idx}
                  saved={isSaved}
                  appStatus={myApps.get(job.id)?.status}
                  matchResult={session ? match : null}
                  onToggleSave={async () => {
                    if (activeLive) {
                      const next = await toggleLiveSavedJob(job.id, isSaved);
                      queryClient.invalidateQueries({ queryKey: ['worker-saved-jobs', uid] });
                      toast({ title: next ? t('savedJob') : t('removedFromSaved'), description: job.title });
                      return;
                    }
                    if (liveMode && !session) {
                      toast({ title: t('signInToSave'), description: t('signInToSaveDesc') });
                      return;
                    }
                    const s = actions.toggleSave(job.id);
                    toast({ title: s ? t('savedJob') : t('removedFromSaved'), description: job.title });
                  }}
                />
              );
            })}
          </div>
        )}
      </section>

      <AlertDialog open={gpsOpen} onOpenChange={setGpsOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('gpsModalTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('gpsModalDesc')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('gpsChooseManually')}</AlertDialogCancel>
            <AlertDialogAction onClick={requestGps}>{t('gpsAllowOnce')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function FindJobs() {
  const [, navigate] = useLocation();
  const search = useSearch();
  const { state, actions, online } = usePilot();
  const { session } = useSession();
  const { lang, t } = useI18n();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { activeLive, hasLiveProfile, uid, profile: p, appsMap: myApps, savedIds } = useWorkerLiveState();

  const urlParams = useMemo(() => new URLSearchParams(search), [search]);
  const urlCityParam = urlParams.get('city');
  const activeCity = resolveLocationSelection(urlCityParam, Boolean(session), hasLiveProfile, p.city) || 'All';

  const q = urlParams.get('q') ?? '';
  const [searchInput, setSearchInput] = useState(q);
  const area = urlParams.get('area') || 'any';
  const radius = urlParams.get('radius') || String(DEFAULT_RADIUS_KM);
  const cats = useMemo(() => {
    const raw = urlParams.get('cat');
    return raw ? raw.split(',').filter(Boolean) : [];
  }, [urlParams]);
  const empType = urlParams.get('empType') || 'any';
  const deliveryMode = urlParams.get('mode') || 'any';
  const payMode = urlParams.get('pay') || 'any';
  const fresherOnly = urlParams.get('fresher') === '1';
  const companyVehicleOnly = urlParams.get('veh') === '1';
  const fuelOnly = urlParams.get('fuel') === '1';
  const noLicence = urlParams.get('nodl') === '1';
  const verifiedOnly = urlParams.get('verified') === '1';
  const sort = (urlParams.get('sort') as Sort) || (session && hasLiveProfile ? 'match' : 'newest');

  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [gpsOpen, setGpsOpen] = useState(false);
  const [gpsNote, setGpsNote] = useState('');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    setSearchInput(q);
  }, [q]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  const updateQuery = (patch: Record<string, string | null>, replace = false) => {
    const next = new URLSearchParams(search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === '' || v === 'any' || (k === 'city' && v === 'All')) {
        if (k === 'city' && v === 'All') {
          next.set('city', 'All');
        } else {
          next.delete(k);
        }
      } else {
        next.set(k, v);
      }
    }
    const qs = next.toString();
    navigate(qs ? `/jobs?${qs}` : '/jobs', { replace });
  };

  const { data: liveJobsData, isLoading: jobsLoading, isError: jobsError, refetch: refetchJobs } = useQuery({
    queryKey: ['live-jobs'],
    enabled: liveMode,
    queryFn: () => getLiveJobs(),
    staleTime: 30_000,
  });

  const baseJobs = useMemo(
    () => (liveMode ? (liveJobsData ?? []) : filterLiveJobs(state.jobs)),
    [liveJobsData, state.jobs]
  );

  const cityAreas = useMemo(() => (activeCity === 'All' ? [] : getLocalitiesForCity(activeCity)), [activeCity]);

  const filtered = useMemo(() => {
    return filterAndRankDeliveryJobs(
      baseJobs,
      {
        q,
        city: activeCity,
        area,
        cats,
        empType,
        deliveryMode,
        payMode,
        fresherOnly,
        companyVehicleOnly,
        fuelOnly,
        noLicence,
        verifiedOnly,
        sort,
        userCoords,
        radiusKm: Number(radius) || DEFAULT_RADIUS_KM,
      },
      session && hasLiveProfile ? p : null
    );
  }, [
    baseJobs, q, activeCity, area, cats, empType, deliveryMode, payMode,
    fresherOnly, companyVehicleOnly, fuelOnly, noLicence, verifiedOnly, sort, p, session, hasLiveProfile, userCoords, radius,
  ]);

  const otherCityEntries = useMemo(() => {
    if (activeCity === 'All' || filtered.length > 0) return [];
    return filterAndRankDeliveryJobs(baseJobs, { sort: 'newest' }, null).slice(0, 3);
  }, [activeCity, filtered.length, baseJobs]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const activeFilterCount =
    cats.length +
    (area !== 'any' ? 1 : 0) +
    (empType !== 'any' ? 1 : 0) +
    (deliveryMode !== 'any' ? 1 : 0) +
    (payMode !== 'any' ? 1 : 0) +
    Number(fresherOnly) +
    Number(companyVehicleOnly) +
    Number(fuelOnly) +
    Number(noLicence) +
    Number(verifiedOnly);

  const clearAll = () => {
    setSearchInput('');
    setUserCoords(null);
    if (!session) saveAnonLocation(null);
    navigate('/jobs?city=All');
  };

  const requestGps = () => {
    setGpsOpen(false);
    if (!('geolocation' in navigator)) {
      setGpsNote(t('gpsUnavailable'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!isValidCoordinate(pos.coords.latitude, pos.coords.longitude)) {
          setGpsNote(t('gpsUnverified'));
          return;
        }
        const matched = findNearestSupportedCity(pos.coords.latitude, pos.coords.longitude, Number(radius) || DEFAULT_RADIUS_KM);
        if (matched && matched.withinRadius) {
          setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          if (!session) saveAnonLocation({ city: matched.city });
          setGpsNote(
            lang === 'hi'
              ? `आपके नज़दीकी शहर से मिलान हुआ: ${matched.city}`
              : `Location matched near ${matched.city} (coordinates not stored).`
          );
          updateQuery({ city: matched.city, area: null });
        } else {
          setGpsNote(t('gpsOutOfRange'));
        }
      },
      () => setGpsNote(t('gpsDenied')),
      { timeout: 10000, maximumAge: 60000 }
    );
  };

  const filtersPanel = (
    <div className="space-y-4 text-xs">
      <div>
        <Label className="mb-1.5 block font-semibold">{t('areaLocality')}</Label>
        <Select value={area} onValueChange={(v) => updateQuery({ area: v === 'any' ? null : v })} disabled={activeCity === 'All'}>
          <SelectTrigger className="h-9 text-xs" data-testid="select-area"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">{activeCity === 'All' ? t('chooseCityFirst') : `${t('anyAreaIn')} ${activeCity}`}</SelectItem>
            {cityAreas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="mb-1.5 block font-semibold">{t('employmentTypeLabel')}</Label>
        <Select value={empType} onValueChange={(v) => updateQuery({ empType: v === 'any' ? null : v })}>
          <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">{t('allEmploymentTypes')}</SelectItem>
            {EMPLOYMENT_TYPES.map((typeItem) => (
              <SelectItem key={typeItem.code} value={typeItem.code}>{lang === 'hi' ? typeItem.labelHi : typeItem.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="mb-1.5 block font-semibold">{t('deliveryModeLabel')}</Label>
        <Select value={deliveryMode} onValueChange={(v) => updateQuery({ mode: v === 'any' ? null : v })}>
          <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">{t('anyDeliveryMode')}</SelectItem>
            {DELIVERY_MODES.map((m) => (
              <SelectItem key={m.code} value={m.code}>{lang === 'hi' ? m.labelHi : m.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="mb-1.5 block font-semibold">{t('payModeLabel')}</Label>
        <Select value={payMode} onValueChange={(v) => updateQuery({ pay: v === 'any' ? null : v })}>
          <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">{t('anyPayMode')}</SelectItem>
            <SelectItem value="monthly">{t('payMonthly')}</SelectItem>
            <SelectItem value="daily">{t('payDaily')}</SelectItem>
            <SelectItem value="per_order">{t('payPerOrder')}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="mb-1.5 block font-semibold">{t('categoriesTitle')}</Label>
        <div className="flex flex-wrap gap-1.5">
          {DELIVERY_CATEGORIES.map((c) => {
            const on = cats.includes(c.code);
            return (
              <button
                key={c.code}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  const nextCats = on ? cats.filter((x) => x !== c.code) : [...cats, c.code];
                  updateQuery({ cat: nextCats.length > 0 ? nextCats.join(',') : null });
                }}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors',
                  on ? 'border-primary bg-primary text-primary-foreground' : 'bg-background hover:bg-muted'
                )}
                data-testid={`filter-category-${c.code}`}
              >
                {lang === 'hi' ? c.labelHi : c.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2.5 pt-2 border-t">
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span>{t('fresherAllowed')}</span>
          <Switch checked={fresherOnly} onCheckedChange={(v) => updateQuery({ fresher: v ? '1' : null })} />
        </label>
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span>{t('companyProvidesVehicle')}</span>
          <Switch checked={companyVehicleOnly} onCheckedChange={(v) => updateQuery({ veh: v ? '1' : null })} />
        </label>
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="flex items-center gap-1.5"><Fuel className="h-3.5 w-3.5" />{t('fuelOrEvAllowance')}</span>
          <Switch checked={fuelOnly} onCheckedChange={(v) => updateQuery({ fuel: v ? '1' : null })} data-testid="switch-fuel" />
        </label>
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="flex items-center gap-1.5"><IdCard className="h-3.5 w-3.5" />{t('noLicenceRequired')}</span>
          <Switch checked={noLicence} onCheckedChange={(v) => updateQuery({ nodl: v ? '1' : null })} data-testid="switch-no-licence" />
        </label>
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="flex items-center gap-1.5"><BadgeCheck className="h-3.5 w-3.5 text-signal" />{t('verifiedEmployersOnly')}</span>
          <Switch checked={verifiedOnly} onCheckedChange={(v) => updateQuery({ verified: v ? '1' : null })} />
        </label>
      </div>

      {activeFilterCount > 0 && (
        <Button variant="ghost" size="sm" onClick={clearAll} className="w-full text-xs" data-testid="button-clear-filters">
          <X className="mr-1 h-3.5 w-3.5" /> {t('clearFilters')}
        </Button>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header Strip */}
      <section className="rounded-2xl border bg-card p-4 shadow-xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">{t('navFindJobs')}</p>
            <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight md:text-3xl" data-testid="text-jobs-count-heading">
              {activeCity === 'All' ? (
                <span>
                  {filtered.length} {filtered.length === 1 ? t('jobAcrossIndiaLabel') : t('jobsAcrossIndiaLabel')}
                </span>
              ) : (
                <>
                  {filtered.length} {filtered.length === 1 ? t('jobInLabel') : t('jobsInLabel')}{' '}
                  <span className="text-primary">{area === 'any' ? activeCity : `${area}, ${activeCity}`}</span>
                </>
              )}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={activeCity}
              onValueChange={(v) => {
                setUserCoords(null);
                if (!session) saveAnonLocation(v === 'All' ? null : { city: v });
                updateQuery({ city: v, area: null });
              }}
            >
              <SelectTrigger className="h-9 w-auto min-w-[155px] gap-1.5 text-xs" data-testid="select-city">
                <MapPin className="h-3.5 w-3.5 text-primary" /><SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">{t('allCities')}</SelectItem>
                {ALL_CITIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                {activeCity !== 'All' && !ALL_CITIES.includes(activeCity) && (
                  <SelectItem value={activeCity}>{activeCity}</SelectItem>
                )}
              </SelectContent>
            </Select>

            {activeCity !== 'All' && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setUserCoords(null);
                  if (!session) saveAnonLocation(null);
                  updateQuery({ city: 'All', area: null });
                }}
                className="h-9 px-2.5 text-xs"
                data-testid="button-clear-city"
              >
                <X className="mr-1 h-3.5 w-3.5" /> {t('clearLocation')}
              </Button>
            )}

            <Select value={radius} onValueChange={(v) => updateQuery({ radius: v })}>
              <SelectTrigger className="h-9 w-auto gap-1.5 text-xs" data-testid="select-radius">
                <Crosshair className="h-3.5 w-3.5 text-primary" /><SelectValue />
              </SelectTrigger>
              <SelectContent>
                {['5', '10', '15', '25', '40'].map((r) => (
                  <SelectItem key={r} value={r}>{lang === 'hi' ? `${r} किमी दायरा` : `${r} km radius`}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button size="sm" variant="outline" onClick={() => setGpsOpen(true)} className="h-9 text-xs" data-testid="button-use-location">
              <LocateFixed className="mr-1.5 h-3.5 w-3.5" /> {t('useCurrentLocation')}
            </Button>
          </div>
        </div>
        {gpsNote && <p className="mt-2 text-xs text-primary font-medium" role="status" data-testid="text-gps-note">{gpsNote}</p>}
      </section>

      {!online && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="status" data-testid="banner-offline">
          <WifiOff className="h-4 w-4 text-amber-600" />{t('offlineMsg')}
        </div>
      )}

      {/* Search & Sort Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          updateQuery({ q: searchInput.trim() || null });
        }}
        className="flex flex-col gap-2.5 sm:flex-row sm:items-center"
      >
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={searchInput}
            onChange={(e) => {
              const val = e.target.value;
              setSearchInput(val);
              updateQuery({ q: val.trim() || null }, true);
            }}
            placeholder={t('searchPlaceholder')}
            className="h-10 bg-card pl-9 text-sm"
            aria-label={t('searchPlaceholder')}
            data-testid="input-search"
          />
        </div>
        <div className="flex gap-2">
          <Select value={sort} onValueChange={(v) => updateQuery({ sort: v })}>
            <SelectTrigger className="h-10 w-[160px] bg-card text-xs" data-testid="select-sort"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="match">{t('sortMatch')}</SelectItem>
              <SelectItem value="newest">{t('sortNewest')}</SelectItem>
              <SelectItem value="salary">{t('sortSalary')}</SelectItem>
              <SelectItem value="expiring">{t('sortExpiring')}</SelectItem>
            </SelectContent>
          </Select>
          <Button type="button" variant="outline" className="h-10 lg:hidden text-xs" onClick={() => setFiltersOpen(true)} data-testid="button-open-filters">
            <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" /> {t('filters')} {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
          </Button>
        </div>
      </form>

      {/* Main Split: Sidebar Filters + Results */}
      <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-20 rounded-xl border bg-card p-4">{filtersPanel}</div>
        </aside>

        <div className="space-y-4">
          {liveMode && jobsLoading ? (
            <div className="grid gap-4 xl:grid-cols-2">{[0, 1, 2, 3].map((i) => <CardSkeleton key={i} />)}</div>
          ) : liveMode && jobsError ? (
            <ErrorState
              title={lang === 'hi' ? 'जॉब्स लोड नहीं हो सकीं' : 'Could not load delivery jobs'}
              body={lang === 'hi' ? 'कृपया इंटरनेट कनेक्शन जांचकर पुनः प्रयास करें।' : 'Please check your connection and try again.'}
              onRetry={() => refetchJobs()}
            />
          ) : paged.length === 0 ? (
            <div className="space-y-6">
              <EmptyState
                icon={SearchX}
                title={baseJobs.length === 0 ? t('noApprovedJobsTitle') : t('noJobsInAreaTitle')}
                body={baseJobs.length === 0 ? t('noApprovedJobsBody') : t('noJobsInAreaBody')}
                action={<Button onClick={clearAll} data-testid="button-empty-clear">{t('resetFilters')}</Button>}
              />
              {otherCityEntries.length > 0 && (
                <div className="rounded-2xl border bg-muted/20 p-4 sm:p-5" data-testid="section-other-cities">
                  <h3 className="text-sm font-bold text-foreground">{t('otherCitiesHeading')}</h3>
                  <p className="mt-0.5 text-xs text-muted-foreground">{t('otherCitiesNote')}</p>
                  <div className="mt-4 grid gap-4 xl:grid-cols-2">
                    {otherCityEntries.map(({ job, match }, i) => (
                      <JobCard
                        key={job.id}
                        job={job}
                        index={i}
                        saved={savedIds.includes(job.id)}
                        appStatus={myApps.get(job.id)?.status}
                        matchResult={session ? match : null}
                        onToggleSave={async () => {
                          if (activeLive) {
                            const next = await toggleLiveSavedJob(job.id, savedIds.includes(job.id));
                            queryClient.invalidateQueries({ queryKey: ['worker-saved-jobs', uid] });
                            toast({ title: next ? t('savedJob') : t('removedFromSaved'), description: job.title });
                            return;
                          }
                          if (liveMode && !session) {
                            toast({ title: t('signInToSave'), description: t('signInToSaveDesc') });
                            return;
                          }
                          const s = actions.toggleSave(job.id);
                          toast({ title: s ? t('savedJob') : t('removedFromSaved'), description: job.title });
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="grid gap-4 xl:grid-cols-2">
                {paged.map(({ job, match }, i) => {
                  const isSaved = savedIds.includes(job.id);
                  return (
                    <JobCard
                      key={job.id}
                      job={job}
                      index={i}
                      saved={isSaved}
                      appStatus={myApps.get(job.id)?.status}
                      matchResult={session ? match : null}
                      onToggleSave={async () => {
                        if (activeLive) {
                          const next = await toggleLiveSavedJob(job.id, isSaved);
                          queryClient.invalidateQueries({ queryKey: ['worker-saved-jobs', uid] });
                          toast({ title: next ? t('savedJob') : t('removedFromSaved'), description: job.title });
                          return;
                        }
                        if (liveMode && !session) {
                          toast({ title: t('signInToSave'), description: t('signInToSaveDesc') });
                          return;
                        }
                        const s = actions.toggleSave(job.id);
                        toast({ title: s ? t('savedJob') : t('removedFromSaved'), description: job.title });
                      }}
                    />
                  );
                })}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t pt-4 text-xs">
                  <span className="text-muted-foreground">
                    {lang === 'hi' ? `पेज ${page} / ${totalPages} (${filtered.length} जॉब्स)` : `Page ${page} of ${totalPages} (${filtered.length} jobs)`}
                  </span>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((x) => Math.max(1, x - 1))}>
                      <ChevronLeft className="h-3.5 w-3.5 mr-1" /> {t('previousPage')}
                    </Button>
                    <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((x) => Math.min(totalPages, x + 1))}>
                      {t('nextPage')} <ChevronRight className="h-3.5 w-3.5 ml-1" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Mobile Filters Modal */}
      <Dialog open={filtersOpen} onOpenChange={setFiltersOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('filters')}</DialogTitle>
            <DialogDescription>{lang === 'hi' ? 'काम का प्रकार, गाड़ी और वेतन के हिसाब से जॉब चुनें।' : 'Filter by delivery category, work type, vehicle & pay mode.'}</DialogDescription>
          </DialogHeader>
          {filtersPanel}
          <DialogFooter>
            <Button onClick={() => setFiltersOpen(false)} data-testid="button-apply-filters">
              {lang === 'hi' ? `${filtered.length} जॉब्स देखें` : `Show ${filtered.length} jobs`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={gpsOpen} onOpenChange={setGpsOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('gpsModalTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('gpsModalDesc')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-gps-decline">{t('gpsChooseManually')}</AlertDialogCancel>
            <AlertDialogAction onClick={requestGps} data-testid="button-gps-allow">{t('gpsAllowOnce')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function JobDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const search = useSearch();
  const { state, actions } = usePilot();
  const { session } = useSession();
  const { ready: authReady, roleStatus } = useAuth();
  const { lang, t } = useI18n();
  const queryClient = useQueryClient();
  const { activeLive, hasLiveProfile, uid, profile: p, appsMap: myApps, savedIds, usageToday } = useWorkerLiveState();
  const { toast } = useToast();

  const [applyOpen, setApplyOpen] = useState(false);
  const [applyBusy, setApplyBusy] = useState(false);
  const [screeningInputs, setScreeningInputs] = useState<Record<string, string>>({});

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('fee_asked');
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);

  const { data: liveJobsData, isLoading } = useQuery({
    queryKey: ['live-jobs'],
    enabled: liveMode && Boolean(id),
    queryFn: () => getLiveJobs(),
    staleTime: 30_000,
  });

  const job = liveMode
    ? (liveJobsData ?? []).find((j) => j.id === id)
    : state.jobs.find((j) => j.id === id);

  const app = job ? myApps.get(job.id) : undefined;

  const mobileVerificationRequired = liveMode && authReady && Boolean(session) && !roleStatus.isAdmin && !roleStatus.phoneVerified;

  useEffect(() => {
    const wantApply = new URLSearchParams(search).get('apply') === '1';
    if (!wantApply || !session || !job || !isLiveJob(job) || app) return;
    if (mobileVerificationRequired) {
      navigate(`/verify-mobile?next=${encodeURIComponent(`/jobs/${job.id}?apply=1`)}`);
      return;
    }
    if (authReady) {
      setApplyOpen(true);
    }
  }, [search, session, authReady, mobileVerificationRequired, job?.id, app, navigate]);

  useEffect(() => {
    const scriptId = 'fw-jobposting-jsonld';
    document.getElementById(scriptId)?.remove();
    if (!job || job.status !== 'approved' || !isLiveJob(job)) return;

    const payload = {
      '@context': 'https://schema.org/',
      '@type': 'JobPosting',
      title: job.title,
      description: job.description,
      datePosted: job.created_at,
      validThrough: job.expires_at,
      employmentType: (job.employment_type || 'FULL_TIME').toUpperCase(),
      hiringOrganization: {
        '@type': 'Organization',
        name: job.company,
      },
      jobLocation: {
        '@type': 'Place',
        address: {
          '@type': 'PostalAddress',
          addressLocality: job.area,
          addressRegion: job.city,
          addressCountry: 'IN',
        },
      },
      baseSalary: {
        '@type': 'MonetaryAmount',
        currency: 'INR',
        value: {
          '@type': 'QuantitativeValue',
          minValue: job.min_salary,
          maxValue: job.max_salary,
          unitText: job.compensation_mode === 'daily' ? 'DAY' : 'MONTH',
        },
      },
    };
    const script = document.createElement('script');
    script.id = scriptId;
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(payload);
    document.head.appendChild(script);

    return () => {
      document.getElementById(scriptId)?.remove();
    };
  }, [job?.id, job?.status]);

  if (liveMode && isLoading && !job) {
    return <div className="mx-auto max-w-4xl"><CardSkeleton /></div>;
  }

  if (!job || (!isLiveJob(job) && !myApps.has(job.id))) {
    return (
      <EmptyState
        icon={SearchX}
        title={lang === 'hi' ? 'जॉब उपलब्ध नहीं है' : 'Job not available'}
        body={lang === 'hi' ? 'यह जॉब बंद हो चुकी है या समय समाप्त हो गया है।' : 'This delivery opening may have closed, paused, or expired.'}
        action={<Link href="/jobs" className="font-semibold text-primary underline">{t('allDeliveryJobsBack')}</Link>}
      />
    );
  }

  const saved = savedIds.includes(job.id);
  const match = session && hasLiveProfile ? evaluateJobMatch(p, job) : null;
  const catLabel = deliveryCategoryLabel(job.delivery_category ?? job.category, lang);
  const empLabel = employmentTypeLabel(job.employment_type ?? 'full_time', lang);
  const modeLabel = deliveryModeLabel(job.delivery_mode ?? job.vehicle, lang);
  const compMode = job.compensation_mode ?? 'monthly';
  const questions = job.screening_questions ?? [];
  const jobLive = isLiveJob(job);

  const handleOpenApply = () => {
    if (!jobLive) return;
    if (!session) {
      navigate(`/login?next=${encodeURIComponent(`/jobs/${job.id}?apply=1`)}`);
      return;
    }
    if (liveMode && !roleStatus.isAdmin && !roleStatus.phoneVerified) {
      toast({
        title: t('verifyMobileActionBannerTitle'),
        description: lang === 'hi'
          ? 'आवेदन करने से पहले +91 मोबाइल नंबर वेरिफाई करें।'
          : 'Verify your 10-digit Indian mobile number via SMS OTP to apply.',
      });
      navigate(`/verify-mobile?next=${encodeURIComponent(`/jobs/${job.id}?apply=1`)}`);
      return;
    }
    setApplyOpen(true);
  };

  const doApply = async () => {
    if (!session) {
      toast({ title: 'Sign in required', description: 'Please sign in as a worker to apply cleanly.' });
      return;
    }
    const answers: ScreeningAnswer[] = questions.map((q) => ({
      question: q.question,
      answer: (screeningInputs[q.id] ?? '').trim(),
    }));
    const missingReq = questions.find((q) => q.required && !(screeningInputs[q.id] ?? '').trim());
    if (missingReq) {
      toast({ title: 'Answer required question', description: missingReq.question, variant: 'destructive' });
      return;
    }

    if (liveMode) {
      setApplyBusy(true);
      const res = await applyToLiveJob(job.id, answers.length > 0 ? answers : undefined);
      setApplyBusy(false);
      if (res.ok) {
        setApplyOpen(false);
        queryClient.invalidateQueries({ queryKey: ['worker-applications', uid] });
        queryClient.invalidateQueries({ queryKey: ['worker-daily-usage', uid] });
        toast({
          title: 'Application sent',
          description: res.data?.wasExisting ? 'Already applied previously.' : 'Your profile & answers have been shared.',
        });
      } else {
        if (isVerifiedMobileRequiredError(res.error)) {
          setApplyOpen(false);
          navigate(`/verify-mobile?next=${encodeURIComponent(`/jobs/${job.id}?apply=1`)}`);
          return;
        }
        toast({ title: 'Could not apply', description: res.error, variant: 'destructive' });
      }
      return;
    }

    const r = actions.apply(job.id);
    setApplyOpen(false);
    toast({ title: r.ok ? 'Application sent' : 'Could not apply', description: r.message, variant: r.ok ? 'default' : 'destructive' });
  };

  const doReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reportDetails.trim().length < 10) {
      toast({ title: 'More details needed', description: 'Please describe what happened in at least 10 characters.', variant: 'destructive' });
      return;
    }
    setReportBusy(true);
    const res = await submitLiveSafetyReport({
      reportKind: 'job',
      jobId: job.id,
      employerId: job.employer_id,
      reasonCode: reportReason,
      details: reportDetails.trim(),
    });
    setReportBusy(false);
    if (res.ok) {
      setReportOpen(false);
      setReportDetails('');
      toast({ title: 'Safety report submitted', description: 'Trust & Safety moderators will inspect this listing urgently.' });
    } else {
      toast({ title: 'Could not submit report', description: res.error, variant: 'destructive' });
    }
  };

  const toggleSave = async () => {
    if (activeLive) {
      const next = await toggleLiveSavedJob(job.id, saved);
      queryClient.invalidateQueries({ queryKey: ['worker-saved-jobs', uid] });
      toast({ title: next ? t('savedJob') : t('removedFromSaved'), description: job.title });
      return;
    }
    if (liveMode && !session) {
      toast({ title: t('signInToSave'), description: t('signInToSaveDesc') });
      return;
    }
    actions.toggleSave(job.id);
  };

  return (
    <div className="mx-auto max-w-4xl pb-20 md:pb-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <Link href="/jobs" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" data-testid="link-back">
          <ArrowLeft className="h-4 w-4" /> {t('allDeliveryJobsBack')}
        </Link>
        <Button variant="ghost" size="sm" onClick={() => setReportOpen(true)} className="text-xs text-muted-foreground hover:text-destructive">
          <Flag className="mr-1.5 h-3.5 w-3.5" /> {t('reportJob')}
        </Button>
      </div>

      <div className="rise overflow-hidden rounded-2xl border bg-card shadow-xs">
        <div className="flex flex-col gap-4 p-5 md:flex-row md:items-start md:p-7">
          <Monogram name={job.company} size="lg" />
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">{catLabel}</span>
              <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{empLabel}</span>
              {job.employer_status === 'verified' && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-signal">
                  <ShieldCheck className="h-3.5 w-3.5" /> {t('verifiedEmployer')}
                </span>
              )}
              {app && <StatusPill status={app.status} />}
            </div>
            <h1 className="mt-2 text-2xl font-extrabold md:text-3xl" data-testid="text-job-title">{job.title}</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {job.company} · {job.area}, {job.city}{job.pincode ? ` (${job.pincode})` : ''}
            </p>
          </div>
        </div>

        {/* Profile Match Card (Authenticated Workers only) */}
        {match && (
          <div className="mx-5 mb-5 rounded-xl border bg-primary/5 p-4 md:mx-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-primary">
                {lang === 'hi' ? `प्रोफ़ाइल मैच: ${match.score}/100` : `Profile Fit: ${match.score}/100`}
              </span>
              {!match.eligible && (
                <span className="text-xs font-semibold text-destructive">
                  {lang === 'hi' ? 'लाइसेंस जरूरी है' : `Missing requirement: ${match.ineligibilityReasons.join(', ')}`}
                </span>
              )}
            </div>
            {match.reasons.length > 0 && (
              <p className="mt-1 text-xs text-muted-foreground">{match.reasons.join(' · ')}</p>
            )}
          </div>
        )}

        {/* Explicit Pay & Logistics Spec Grid */}
        <dl className="grid grid-cols-2 gap-px border-y bg-border md:grid-cols-4">
          <div className="bg-card p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {compMode === 'daily' ? t('payDaily') : compMode === 'per_order' ? t('payPerOrder') : t('payMonthly')}
            </dt>
            <dd className="mt-1 font-bold text-foreground">
              {compMode === 'daily' && job.daily_pay_inr
                ? `${inr(job.daily_pay_inr)} ${t('perDay')}`
                : compMode === 'per_order' && job.per_order_pay_inr
                  ? `${inr(job.per_order_pay_inr)} ${t('perOrderVar')}`
                  : `${salaryRange(job)} ${t('perMonth')}`}
            </dd>
          </div>
          <div className="bg-card p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{t('deliveryModeLabel')}</dt>
            <dd className="mt-1 font-semibold flex items-center gap-1">
              <Bike className="h-3.5 w-3.5 text-primary" /> {modeLabel}
            </dd>
          </div>
          <div className="bg-card p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {lang === 'hi' ? 'गाड़ी व लाइसेंस' : 'Vehicle & DL'}
            </dt>
            <dd className="mt-1 font-semibold">
              {job.company_vehicle_provided ? t('companyVehicle') : (lang === 'hi' ? 'अपनी गाड़ी' : 'Own vehicle')} · {job.licence_required ? t('dlRequired') : t('noLicenceRequired')}
            </dd>
          </div>
          <div className="bg-card p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {lang === 'hi' ? 'पद व अंतिम तिथि' : 'Openings & Closing'}
            </dt>
            <dd className="mt-1 font-semibold">
              {job.openings} {t('openingsCount')} · {istDate(job.expires_at)} ({Math.max(0, daysLeft(job.expires_at))}{t('daysLeftWord')})
            </dd>
          </div>
        </dl>

        {/* Main Details + Desktop Action Column */}
        <div className="grid gap-6 p-5 md:grid-cols-[1fr_280px] md:p-7">
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-bold">{t('roleRouteDetails')}</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-foreground/85">{job.description}</p>
            </div>

            <div className="grid gap-3 rounded-xl border bg-muted/20 p-4 text-xs sm:grid-cols-2">
              <div><span className="text-muted-foreground">{lang === 'hi' ? 'शिफ्ट समय:' : 'Shift Timing:'}</span> <strong>{job.shift_start && job.shift_end ? `${job.shift_start} – ${job.shift_end}` : job.shift}</strong></div>
              <div><span className="text-muted-foreground">{lang === 'hi' ? 'अनुभव:' : 'Experience:'}</span> <strong>{job.experience_required || job.experience}</strong></div>
              <div><span className="text-muted-foreground">{lang === 'hi' ? 'ईंधन / EV सहायता:' : 'Fuel / EV Support:'}</span> <strong>{job.ev_charging_allowance ? t('evCharging') : job.fuel_allowance ? t('fuelAllowance') : (lang === 'hi' ? 'सामान्य वेतन' : 'Standard base pay')}</strong></div>
              <div><span className="text-muted-foreground">{lang === 'hi' ? 'इंटरव्यू मोड:' : 'Interview Mode:'}</span> <strong>{job.interview_mode ? job.interview_mode.replace('_', ' ') : 'Hub walk-in'}</strong></div>
              {job.reporting_hub && <div className="sm:col-span-2"><span className="text-muted-foreground">{lang === 'hi' ? 'रिपोर्टिंग हब / ज़ोन:' : 'Reporting Hub / Zone:'}</span> <strong>{job.reporting_hub}{job.delivery_zone ? ` · ${job.delivery_zone}` : ''}</strong></div>}
              {job.incentive_summary && <div className="sm:col-span-2"><span className="text-muted-foreground">{lang === 'hi' ? 'इंसेंटिव / बोनस:' : 'Incentives / Bonus:'}</span> <strong>{job.incentive_summary}</strong></div>}
              {job.deductions_note && <div className="sm:col-span-2"><span className="text-muted-foreground">{lang === 'hi' ? 'अन्य नियम / बैग नीति:' : 'Deductions / Bag Policy:'}</span> <strong>{job.deductions_note}</strong></div>}
            </div>

            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-xs">
              <p className="font-bold flex items-center gap-1.5 text-foreground">
                <ShieldAlert className="h-4 w-4 text-amber-600" /> {t('trustTitle1')}
              </p>
              <p className="mt-1 text-muted-foreground">{t('safetyNotice')}</p>
            </div>
          </div>

          {/* Desktop Action Card */}
          <div className="hidden md:block space-y-3">
            {app ? (
              <div className="rounded-xl border bg-muted/40 p-4 text-sm">
                <p className="font-semibold flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-signal" /> {t('applied')} {ago(app.created_at)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {lang === 'hi' ? 'स्थिति:' : 'Current stage:'} <strong className="capitalize">{app.status.replace('_', ' ')}</strong>
                </p>
                <Link href="/applications" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary underline" data-testid="link-track-application">
                  {t('viewApplication')} <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            ) : (
              <Button size="lg" disabled={!jobLive} className="w-full font-semibold" onClick={handleOpenApply} data-testid="button-apply">
                {jobLive ? t('applyNow') : t('closedJob')}
              </Button>
            )}
            <Button variant="outline" className="w-full" onClick={toggleSave} data-testid="button-save-detail">
              {saved ? <><BookmarkCheck className="mr-1.5 h-4 w-4 text-primary" /> {t('savedJob')}</> : <><Bookmark className="mr-1.5 h-4 w-4" /> {t('saveJob')}</>}
            </Button>
            {session ? (
              <p className="text-center font-mono text-[11px] text-muted-foreground">
                {usageToday}/{DAILY_LIMIT} {t('appliedTodayStat')} (IST)
              </p>
            ) : (
              <p className="text-center text-[11px] text-muted-foreground">{t('signInToApplyFree')}</p>
            )}
          </div>
        </div>
      </div>

      {/* Sticky Mobile CTA */}
      <div className="fixed bottom-16 left-0 right-0 z-20 flex items-center gap-2 border-t bg-card/95 px-4 py-2.5 backdrop-blur md:hidden">
        <Button variant="outline" size="icon" onClick={toggleSave} aria-label={t('saveJob')}>
          {saved ? <BookmarkCheck className="h-4 w-4 text-primary" /> : <Bookmark className="h-4 w-4" />}
        </Button>
        {app ? (
          <Link href="/applications" className="flex-1 inline-flex h-10 items-center justify-center rounded-md bg-muted text-xs font-semibold">
            {t('applied')} · {t('viewApplication')}
          </Link>
        ) : (
          <Button className="flex-1 h-10 font-semibold" disabled={!jobLive} onClick={handleOpenApply}>
            {!jobLive ? t('closedJob') : session ? `${t('applyNow')} (${usageToday}/${DAILY_LIMIT})` : t('applyNow')}
          </Button>
        )}
      </div>

      {/* Apply + Screening Questions Dialog */}
      <Dialog open={applyOpen} onOpenChange={setApplyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Apply to {job.company}</DialogTitle>
            <DialogDescription>Review what this employer receives when you apply.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 text-xs">
            <ul className="grid grid-cols-2 gap-2 rounded-lg bg-muted p-3 text-foreground">
              <li><span className="text-muted-foreground">Display Name</span><br /><strong>{p.first_name || 'Not set'}</strong></li>
              <li><span className="text-muted-foreground">Locality</span><br /><strong>{p.area || p.city || 'Not set'}</strong></li>
              <li><span className="text-muted-foreground">Experience</span><br /><strong>{p.experience || 'Not set'}</strong></li>
              <li><span className="text-muted-foreground">Vehicle</span><br /><strong>{p.vehicle || 'Not set'}</strong></li>
            </ul>

            {questions.length > 0 && (
              <div className="space-y-3 border-t pt-3">
                <p className="font-semibold text-foreground">Employer screening questions</p>
                {questions.map((q) => (
                  <div key={q.id} className="space-y-1">
                    <Label className="text-xs">{q.question}{q.required ? ' *' : ''}</Label>
                    <Input
                      value={screeningInputs[q.id] ?? ''}
                      onChange={(e) => setScreeningInputs((prev) => ({ ...prev, [q.id]: e.target.value }))}
                      placeholder="Your short answer..."
                    />
                  </div>
                ))}
              </div>
            )}

            <p className="flex items-center gap-1.5 text-signal font-medium">
              <ShieldCheck className="h-4 w-4" /> Your personal phone number remains masked and protected.
            </p>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setApplyOpen(false)}>Cancel</Button>
            <Button disabled={applyBusy} onClick={doApply} data-testid="button-confirm-apply">
              {applyBusy ? 'Sending...' : 'Send application'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Report Job Safety Dialog */}
      <Dialog open={reportOpen} onOpenChange={setReportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Report Suspicious Job Listing</DialogTitle>
            <DialogDescription>Help keep FleetWala fee-free and delivery-only.</DialogDescription>
          </DialogHeader>
          <form onSubmit={doReport} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label>Reason</Label>
              <Select value={reportReason} onValueChange={setReportReason}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="fee_asked">Asked for deposit / registration fee</SelectItem>
                  <SelectItem value="non_delivery">Not a genuine delivery role</SelectItem>
                  <SelectItem value="misleading_pay">Misleading or fake pay promise</SelectItem>
                  <SelectItem value="fake_job">Fake employer / scam contact request</SelectItem>
                  <SelectItem value="other">Other safety concern</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Details (min 10 characters)</Label>
              <Textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Describe what looks suspicious or unsafe..."
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setReportOpen(false)}>Cancel</Button>
              <Button type="submit" variant="destructive" disabled={reportBusy}>
                {reportBusy ? 'Submitting...' : 'Submit safety report'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function SavedJobs() {
  const { state, actions } = usePilot();
  const { lang, t } = useI18n();
  const queryClient = useQueryClient();
  const { activeLive, uid, appsMap: myApps, savedIds } = useWorkerLiveState();

  const { data: liveJobsList } = useQuery({
    queryKey: ['live-jobs'],
    enabled: liveMode,
    queryFn: () => getLiveJobs(),
    staleTime: 30_000,
  });

  const poolJobs = activeLive ? (liveJobsList ?? []) : state.jobs;
  const jobs = savedIds.map((id) => poolJobs.find((j) => j.id === id)).filter((j): j is NonNullable<typeof j> => !!j);

  return (
    <div>
      <PageHeaderLite
        title={t('savedJobsTitle')}
        sub={
          lang === 'hi'
            ? `${jobs.length} सेव की गई जॉब्स`
            : activeLive
              ? `${jobs.length} bookmarked to your account`
              : `${jobs.length} saved on this device`
        }
      />
      {jobs.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title={t('noSavedJobsTitle')}
          body={t('noSavedJobsBody')}
          action={<Link href="/jobs" className="font-semibold text-primary underline">{t('browseAllOpenings')}</Link>}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {jobs.map((j, i) => (
            <div key={j.id} className={cn(!isLiveJob(j) && 'opacity-60')}>
              <JobCard
                job={j}
                index={i}
                saved
                onToggleSave={async () => {
                  if (activeLive) {
                    await toggleLiveSavedJob(j.id, true);
                    queryClient.invalidateQueries({ queryKey: ['worker-saved-jobs', uid] });
                  } else {
                    actions.toggleSave(j.id);
                  }
                }}
                appStatus={myApps.get(j.id)?.status}
              />
              {!isLiveJob(j) && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {lang === 'hi' ? 'यह जॉब अब आवेदन नहीं ले रही है।' : 'No longer accepting applications.'}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PageHeaderLite({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="rise mb-6">
      <h1 className="text-3xl font-extrabold md:text-4xl" data-testid="text-page-title">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{sub}</p>
    </div>
  );
}
