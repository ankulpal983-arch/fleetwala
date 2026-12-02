import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, ArrowRight, BadgeCheck, Bike, Bookmark, BookmarkCheck, CalendarClock,
  CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Crosshair, EyeOff,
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
import { CardSkeleton, EmptyState, Meter, Monogram, StatusPill } from '@/components/common';
import { DAILY_LIMIT, profileProgress, usePilot } from '@/lib/store';
import { DEFAULT_RADIUS_KM, findNearestSupportedCity, isLiveJob, isValidCoordinate, istDay, liveJobs as filterLiveJobs } from '@/lib/rules';
import { ago, daysLeft, inr, istDate, salaryRange } from '@/lib/format';
import { ALL_CITIES, getLocalitiesForCity, locationMatchesQuery } from '@/lib/locations';
import {
  DELIVERY_CATEGORIES, DELIVERY_MODES, EMPLOYMENT_TYPES, comparableMonthlyEstimate,
  deliveryCategoryLabel, deliveryModeLabel, employmentTypeLabel, mapLegacyCategoryToV2, normalizeDeliveryMode,
} from '@/lib/taxonomy';
import { evaluateJobMatch } from '@/lib/matching';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Application, Job, ScreeningAnswer } from '@/lib/types';
import { liveMode, useSession } from '@/lib/supabase';
import {
  applyToLiveJob, getLiveApplications, getLiveJobs, getLiveSavedJobs,
  getLiveWorkerDailyUsage, getLiveWorkerInterviews, getLiveWorkerProfile,
  submitLiveSafetyReport, toggleLiveSavedJob,
} from '@/lib/repo';

type Sort = 'match' | 'newest' | 'salary' | 'expiring';
const PAGE_SIZE = 12;

export function useWorkerLiveState() {
  const { state } = usePilot();
  const { session, user } = useSession();
  const activeLive = liveMode && Boolean(session && user?.id);
  const uid = user?.id ?? null;

  const { data: liveProfile } = useQuery({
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

  const profile = activeLive ? (liveProfile ?? state.profile) : state.profile;
  const applications = activeLive ? (liveApps ?? []) : state.applications;
  const savedIds = activeLive ? (liveSaved ?? []) : state.saved;

  const appsMap = useMemo(() => new Map<string, Application>(applications.map((a) => [a.job_id, a])), [applications]);
  const today = istDay(new Date().toISOString());
  const usageToday = activeLive
    ? (liveDailyUsage ?? 0)
    : state.applications.filter((a) => istDay(a.created_at) === today && a.status !== 'withdrawn').length;

  const hasLiveProfile = Boolean(liveProfile);
  return { activeLive, hasLiveProfile, uid, profile, applications, appsMap, savedIds, usageToday };
}

export function WorkerHome() {
  const [, navigate] = useLocation();
  const { state, actions, online } = usePilot();
  const { session, user } = useSession();
  const { lang } = useI18n();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { activeLive, uid, profile: p, applications, appsMap: myApps, savedIds, usageToday } = useWorkerLiveState();
  const prog = profileProgress(p);
  const [quickQ, setQuickQ] = useState('');

  const { data: liveJobsData, isLoading: jobsLoading } = useQuery({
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

  const recommendedJobs = useMemo(() => {
    return allLiveJobs
      .map((j) => ({ job: j, match: evaluateJobMatch(p, j) }))
      .sort((a, b) => Number(b.match.eligible) - Number(a.match.eligible) || b.match.score - a.match.score)
      .slice(0, 6);
  }, [allLiveJobs, p]);

  const activeCount = applications.filter((a) => !['rejected', 'withdrawn'].includes(a.status)).length;
  const pendingInterviews = liveInterviews.filter((i) => i.status === 'scheduled' || i.status === 'accepted');

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const qs = new URLSearchParams();
    if (quickQ.trim()) qs.set('q', quickQ.trim());
    navigate(qs.toString() ? `/jobs?${qs.toString()}` : '/jobs');
  };

  return (
    <div className="space-y-6">
      {/* Worker Hero */}
      <section className="rise rounded-2xl border bg-gradient-to-br from-primary to-primary/85 p-5 text-primary-foreground shadow-sm md:p-7">
        <div className="grid gap-6 lg:grid-cols-[1.45fr_1fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary-foreground/80">
              {lang === 'hi' ? 'नमस्ते' : 'Namaste'}{p.first_name ? `, ${p.first_name}` : ''}
            </p>
            <h1 className="mt-1 font-display text-3xl font-extrabold leading-tight md:text-4xl">
              {allLiveJobs.length} jobs open <span className="text-accent-foreground/90 underline decoration-accent/80">around {p.area || p.city || 'India'}</span>
            </h1>
            <p className="mt-2 max-w-xl text-sm text-primary-foreground/85">
              Verified last-mile, dark store, warehouse, and hub roles. Rule-matched by your city, locality, vehicle, and licence eligibility.
            </p>

            <form onSubmit={handleQuickSearch} className="mt-4 flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={quickQ}
                  onChange={(e) => setQuickQ(e.target.value)}
                  placeholder="Search rider, dark store, Zepto-style hub, Dwarka..."
                  className="h-11 bg-card pl-9 text-foreground"
                  data-testid="input-home-search"
                />
              </div>
              <Button type="submit" variant="secondary" className="h-11 px-5 font-semibold" data-testid="button-home-search">
                Search Delivery Jobs <ArrowRight className="ml-1.5 h-4 w-4" />
              </Button>
            </form>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <Link
              href={session ? '/profile' : '/onboarding/worker'}
              className="rounded-xl bg-primary-foreground/12 p-4 transition-colors hover:bg-primary-foreground/20"
              data-testid="card-profile-progress"
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>Profile completeness</span>
                <span className="font-mono font-bold">{prog.pct}%</span>
              </div>
              <div className="mt-2"><Meter value={prog.pct} max={100} tone="signal" /></div>
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-primary-foreground/80">
                <EyeOff className="h-3.5 w-3.5" />
                {p.discoverable ? 'Discoverable by verified employers' : 'Hidden from search · Apply-only privacy'}
              </p>
            </Link>

            <div className="grid grid-cols-3 gap-2 rounded-xl bg-primary-foreground/12 p-3 text-center">
              <Link href="/applications" className="rounded-lg p-1.5 hover:bg-primary-foreground/10">
                <p className="font-mono text-lg font-bold">{activeCount}</p>
                <p className="text-[11px] text-primary-foreground/80">Applications</p>
              </Link>
              <Link href="/interviews" className="rounded-lg p-1.5 hover:bg-primary-foreground/10">
                <p className="font-mono text-lg font-bold">{pendingInterviews.length}</p>
                <p className="text-[11px] text-primary-foreground/80">Interviews</p>
              </Link>
              <div className="rounded-lg p-1.5" data-testid="card-daily-usage">
                <p className="font-mono text-lg font-bold">{usageToday}/{DAILY_LIMIT}</p>
                <p className="text-[11px] text-primary-foreground/80">Applied today</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {!online && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="status" data-testid="banner-offline">
          <WifiOff className="h-4 w-4 text-amber-600" />You are offline. Viewing cached details; live job applications require an active connection.
        </div>
      )}

      {/* Incomplete Profile Nudge */}
      {session && prog.pct < 100 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4">
          <div className="flex items-start gap-3">
            <Sparkles className="mt-0.5 h-5 w-5 text-primary shrink-0" />
            <div>
              <p className="text-sm font-bold">Finish your delivery profile ({prog.pct}% complete)</p>
              <p className="text-xs text-muted-foreground">Add your locality, vehicle ownership, and driving licence status for accurate job matching.</p>
            </div>
          </div>
          <Link href="/onboarding/worker" className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground">
            Complete Profile
          </Link>
        </div>
      )}

      {/* Quick Category Pills */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold">Browse by delivery category</h2>
          <Link href="/jobs" className="text-xs font-semibold text-primary hover:underline">Advanced filters →</Link>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {DELIVERY_CATEGORIES.slice(0, 8).map((c) => (
            <Link
              key={c.code}
              href={`/jobs?cat=${encodeURIComponent(c.code)}`}
              className="shrink-0 rounded-full border bg-card px-3.5 py-1.5 text-xs font-medium hover:border-primary/40 hover:text-primary"
            >
              {lang === 'hi' ? c.labelHi : c.label}
            </Link>
          ))}
        </div>
      </section>

      {/* Matched Delivery Jobs Feed */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">Best matched delivery jobs</h2>
            <p className="text-xs text-muted-foreground">Ordered by location, vehicle compatibility, licence eligibility, and category preference.</p>
          </div>
          <Link href="/jobs" className="inline-flex items-center gap-1 rounded-md border bg-card px-3 py-1.5 text-xs font-semibold hover:bg-muted">
            View all ({allLiveJobs.length}) <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {liveMode && jobsLoading ? (
          <div className="grid gap-4 xl:grid-cols-2">{[0, 1, 2, 3].map((i) => <CardSkeleton key={i} />)}</div>
        ) : recommendedJobs.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="No approved delivery jobs available right now"
            body="New logistics & last-mile openings appear here as soon as verified employers post and moderation approves them."
            action={<Link href="/jobs" className="font-semibold text-primary underline">Open Job Search</Link>}
          />
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {recommendedJobs.map(({ job, match }, idx) => {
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
                      toast({ title: next ? 'Saved' : 'Removed from saved', description: job.title });
                      return;
                    }
                    if (liveMode && !session) {
                      toast({ title: 'Sign in to save jobs', description: 'Create a free worker account to bookmark jobs.' });
                      return;
                    }
                    const s = actions.toggleSave(job.id);
                    toast({ title: s ? 'Saved' : 'Removed from saved', description: job.title });
                  }}
                />
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export function FindJobs() {
  const { state, actions, online } = usePilot();
  const { session } = useSession();
  const { lang } = useI18n();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { activeLive, hasLiveProfile, uid, profile: p, appsMap: myApps, savedIds, usageToday } = useWorkerLiveState();

  const initialParams = useMemo(() => {
    if (typeof window === 'undefined') return new URLSearchParams();
    return new URLSearchParams(window.location.search);
  }, []);

  const [q, setQ] = useState(initialParams.get('q') ?? '');
  const [city, setCity] = useState(initialParams.get('city') || 'All');
  const [area, setArea] = useState('any');
  const [radius, setRadius] = useState(String(DEFAULT_RADIUS_KM));
  const [cats, setCats] = useState<string[]>(() => {
    const c = initialParams.get('cat');
    return c ? [c] : [];
  });
  const [empType, setEmpType] = useState(initialParams.get('empType') || 'any');
  const [deliveryMode, setDeliveryMode] = useState('any');
  const [payMode, setPayMode] = useState('any');
  const [fresherOnly, setFresherOnly] = useState(false);
  const [companyVehicleOnly, setCompanyVehicleOnly] = useState(false);
  const [fuelOnly, setFuelOnly] = useState(false);
  const [noLicence, setNoLicence] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [sort, setSort] = useState<Sort>(session ? 'match' : 'newest');
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [gpsOpen, setGpsOpen] = useState(false);
  const [gpsNote, setGpsNote] = useState('');
  const [cityTouched, setCityTouched] = useState(Boolean(initialParams.get('city')));

  useEffect(() => {
    if (!cityTouched && (!activeLive || hasLiveProfile) && p.city) {
      setCity(p.city);
    }
  }, [p.city, cityTouched, activeLive, hasLiveProfile]);

  const { data: liveJobsData, isLoading: jobsLoading } = useQuery({
    queryKey: ['live-jobs'],
    enabled: liveMode,
    queryFn: () => getLiveJobs(),
    staleTime: 30_000,
  });

  const baseJobs = useMemo(
    () => (liveMode ? (liveJobsData ?? []) : filterLiveJobs(state.jobs)),
    [liveJobsData, state.jobs]
  );

  const cityAreas = useMemo(() => (city === 'All' ? [] : getLocalitiesForCity(city)), [city]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = baseJobs.filter((j) => {
      if (city !== 'All' && !locationMatchesQuery(j.city, j.area, city)) return false;
      if (area !== 'any' && !locationMatchesQuery(j.city, j.area, area)) return false;
      if (cats.length > 0) {
        const jobCatV2 = j.delivery_category ?? mapLegacyCategoryToV2(j.category);
        if (!cats.includes(jobCatV2) && !cats.includes(j.category)) return false;
      }
      if (empType !== 'any' && (j.employment_type ?? 'full_time') !== empType) return false;
      if (deliveryMode !== 'any' && normalizeDeliveryMode(j.delivery_mode ?? j.vehicle) !== deliveryMode) return false;
      if (payMode !== 'any' && (j.compensation_mode ?? 'monthly') !== payMode) return false;
      if (fresherOnly && !j.fresher_friendly && !String(j.experience).toLowerCase().includes('fresher')) return false;
      if (companyVehicleOnly && !j.company_vehicle_provided) return false;
      if (fuelOnly && !j.fuel_allowance && !j.ev_charging_allowance) return false;
      if (noLicence && j.licence_required) return false;
      if (verifiedOnly && j.employer_status !== 'verified') return false;
      if (needle) {
        const hay = `${j.title} ${j.company} ${j.city} ${j.area} ${j.reporting_hub ?? ''} ${deliveryCategoryLabel(j.delivery_category ?? j.category, 'en')}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    const scored = list.map((job) => ({ job, match: evaluateJobMatch(p, job) }));
    scored.sort((a, b) => {
      if (sort === 'match') {
        return Number(b.match.eligible) - Number(a.match.eligible) || b.match.score - a.match.score;
      }
      if (sort === 'salary') {
        return comparableMonthlyEstimate(b.job).monthlyValue - comparableMonthlyEstimate(a.job).monthlyValue;
      }
      if (sort === 'expiring') {
        return new Date(a.job.expires_at).getTime() - new Date(b.job.expires_at).getTime();
      }
      return new Date(b.job.created_at).getTime() - new Date(a.job.created_at).getTime();
    });
    return scored;
  }, [
    baseJobs, q, city, area, cats, empType, deliveryMode, payMode,
    fresherOnly, companyVehicleOnly, fuelOnly, noLicence, verifiedOnly, sort, p,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => { setPage(1); }, [q, city, area, cats, empType, deliveryMode, payMode, fresherOnly, companyVehicleOnly, fuelOnly, noLicence, verifiedOnly, sort]);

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
    setQ('');
    setCity('All');
    setCityTouched(true);
    setArea('any');
    setCats([]);
    setEmpType('any');
    setDeliveryMode('any');
    setPayMode('any');
    setFresherOnly(false);
    setCompanyVehicleOnly(false);
    setFuelOnly(false);
    setNoLicence(false);
    setVerifiedOnly(false);
  };

  const requestGps = () => {
    setGpsOpen(false);
    if (!('geolocation' in navigator)) {
      setGpsNote('Browser geolocation unavailable. Select city and area manually.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!isValidCoordinate(pos.coords.latitude, pos.coords.longitude)) {
          setGpsNote('Could not verify device location. Select city manually.');
          return;
        }
        const matched = findNearestSupportedCity(pos.coords.latitude, pos.coords.longitude);
        if (matched && matched.withinRadius) {
          setCity(matched.city);
          setCityTouched(true);
          setArea('any');
          setGpsNote(`Location matched near ${matched.city} (~${Math.round(matched.distanceKm)} km; coordinates not stored).`);
        } else {
          setGpsNote('No hub within automatic GPS range; showing All India jobs.');
        }
      },
      () => setGpsNote('Location permission declined. Choose your city and locality manually.'),
      { timeout: 10000, maximumAge: 60000 }
    );
  };

  const filtersPanel = (
    <div className="space-y-4 text-xs">
      <div>
        <Label className="mb-1.5 block font-semibold">Area / Locality</Label>
        <Select value={area} onValueChange={setArea} disabled={city === 'All'}>
          <SelectTrigger className="h-9 text-xs" data-testid="select-area"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">{city === 'All' ? 'Choose a city first' : `Any area in ${city}`}</SelectItem>
            {cityAreas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="mb-1.5 block font-semibold">Employment Type</Label>
        <Select value={empType} onValueChange={setEmpType}>
          <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">All employment types</SelectItem>
            {EMPLOYMENT_TYPES.map((t) => (
              <SelectItem key={t.code} value={t.code}>{lang === 'hi' ? t.labelHi : t.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="mb-1.5 block font-semibold">Delivery Mode / Vehicle</Label>
        <Select value={deliveryMode} onValueChange={setDeliveryMode}>
          <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any delivery mode</SelectItem>
            {DELIVERY_MODES.map((m) => (
              <SelectItem key={m.code} value={m.code}>{lang === 'hi' ? m.labelHi : m.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="mb-1.5 block font-semibold">Compensation Mode</Label>
        <Select value={payMode} onValueChange={setPayMode}>
          <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any pay structure</SelectItem>
            <SelectItem value="monthly">Fixed Monthly Salary</SelectItem>
            <SelectItem value="daily">Daily Shift Payout</SelectItem>
            <SelectItem value="per_order">Per-Order / Variable</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div>
        <Label className="mb-1.5 block font-semibold">Delivery Categories (14)</Label>
        <div className="flex flex-wrap gap-1.5">
          {DELIVERY_CATEGORIES.map((c) => {
            const on = cats.includes(c.code);
            return (
              <button
                key={c.code}
                type="button"
                aria-pressed={on}
                onClick={() => setCats(on ? cats.filter((x) => x !== c.code) : [...cats, c.code])}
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
          <span>Fresher allowed</span>
          <Switch checked={fresherOnly} onCheckedChange={setFresherOnly} />
        </label>
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span>Company provides vehicle</span>
          <Switch checked={companyVehicleOnly} onCheckedChange={setCompanyVehicleOnly} />
        </label>
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="flex items-center gap-1.5"><Fuel className="h-3.5 w-3.5" />Fuel / EV allowance</span>
          <Switch checked={fuelOnly} onCheckedChange={setFuelOnly} data-testid="switch-fuel" />
        </label>
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="flex items-center gap-1.5"><IdCard className="h-3.5 w-3.5" />No DL required</span>
          <Switch checked={noLicence} onCheckedChange={setNoLicence} data-testid="switch-no-licence" />
        </label>
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className="flex items-center gap-1.5"><BadgeCheck className="h-3.5 w-3.5 text-signal" />Verified employers only</span>
          <Switch checked={verifiedOnly} onCheckedChange={setVerifiedOnly} />
        </label>
      </div>

      {activeFilterCount > 0 && (
        <Button variant="ghost" size="sm" onClick={clearAll} className="w-full text-xs" data-testid="button-clear-filters">
          <X className="mr-1 h-3.5 w-3.5" /> Clear all filters
        </Button>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header Strip */}
      <section className="rounded-2xl border bg-card p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-primary">Delivery Job Search</p>
            <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight md:text-3xl">
              {filtered.length} jobs open <span className="text-primary">{city === 'All' ? 'across India' : `in ${area === 'any' ? city : area}`}</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select value={city} onValueChange={(v) => { setCity(v); setCityTouched(true); setArea('any'); }}>
              <SelectTrigger className="h-9 w-auto min-w-[140px] gap-1.5 text-xs" data-testid="select-city">
                <MapPin className="h-3.5 w-3.5 text-primary" /><SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="All">All India Cities</SelectItem>
                {ALL_CITIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>

            <Select value={radius} onValueChange={setRadius}>
              <SelectTrigger className="h-9 w-auto gap-1.5 text-xs" data-testid="select-radius">
                <Crosshair className="h-3.5 w-3.5 text-primary" /><SelectValue />
              </SelectTrigger>
              <SelectContent>
                {['5', '10', '15', '25', '40'].map((r) => <SelectItem key={r} value={r}>{r} km radius</SelectItem>)}
              </SelectContent>
            </Select>

            <Button size="sm" variant="outline" onClick={() => setGpsOpen(true)} className="h-9 text-xs" data-testid="button-use-location">
              <LocateFixed className="mr-1.5 h-3.5 w-3.5" /> Use GPS
            </Button>
          </div>
        </div>
        {gpsNote && <p className="mt-2 text-xs text-primary font-medium" role="status" data-testid="text-gps-note">{gpsNote}</p>}
      </section>

      {!online && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm" role="status" data-testid="banner-offline">
          <WifiOff className="h-4 w-4 text-amber-600" />You are offline. Live job search requires an active connection.
        </div>
      )}

      {/* Search & Sort Bar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search rider, dark store, warehouse, company, locality..."
            className="h-10 bg-card pl-9 text-sm"
            aria-label="Search delivery jobs"
            data-testid="input-search"
          />
        </div>
        <div className="flex gap-2">
          <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
            <SelectTrigger className="h-10 w-[170px] bg-card text-xs" data-testid="select-sort"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="match">Match order</SelectItem>
              <SelectItem value="newest">Newest first</SelectItem>
              <SelectItem value="salary">Highest est. pay</SelectItem>
              <SelectItem value="expiring">Closing soon</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" className="h-10 lg:hidden text-xs" onClick={() => setFiltersOpen(true)} data-testid="button-open-filters">
            <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" /> Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
          </Button>
        </div>
      </div>

      {/* Main Split: Sidebar Filters + Results */}
      <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
        <aside className="hidden lg:block">
          <div className="sticky top-20 rounded-xl border bg-card p-4">{filtersPanel}</div>
        </aside>

        <div className="space-y-4">
          {liveMode && jobsLoading ? (
            <div className="grid gap-4 xl:grid-cols-2">{[0, 1, 2, 3].map((i) => <CardSkeleton key={i} />)}</div>
          ) : paged.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title={baseJobs.length === 0 ? 'No approved jobs yet' : 'No matching delivery jobs'}
              body={baseJobs.length === 0 ? 'No verified employers have live approved jobs yet. Check back shortly.' : 'Try expanding your city, locality, or removing a filter.'}
              action={<Button onClick={clearAll} data-testid="button-empty-clear">Reset filters</Button>}
            />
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
                          toast({ title: next ? 'Saved' : 'Removed from saved', description: job.title });
                          return;
                        }
                        if (liveMode && !session) {
                          toast({ title: 'Sign in to save jobs', description: 'Create a free worker account to bookmark jobs.' });
                          return;
                        }
                        const s = actions.toggleSave(job.id);
                        toast({ title: s ? 'Saved' : 'Removed from saved', description: job.title });
                      }}
                    />
                  );
                })}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-between border-t pt-4 text-xs">
                  <span className="text-muted-foreground">Page {page} of {totalPages} ({filtered.length} jobs)</span>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((x) => Math.max(1, x - 1))}>
                      <ChevronLeft className="h-3.5 w-3.5 mr-1" /> Previous
                    </Button>
                    <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((x) => Math.min(totalPages, x + 1))}>
                      Next <ChevronRight className="h-3.5 w-3.5 ml-1" />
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
            <DialogTitle>Filter delivery jobs</DialogTitle>
            <DialogDescription>Narrow results by category, shift, vehicle &amp; pay mode.</DialogDescription>
          </DialogHeader>
          {filtersPanel}
          <DialogFooter>
            <Button onClick={() => setFiltersOpen(false)} data-testid="button-apply-filters">Show {filtered.length} jobs</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={gpsOpen} onOpenChange={setGpsOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Share your location once?</AlertDialogTitle>
            <AlertDialogDescription>
              Your browser asks permission only to match your nearest hub city locally on this device. FleetWala never stores GPS coordinates.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-gps-decline">Choose manually</AlertDialogCancel>
            <AlertDialogAction onClick={requestGps} data-testid="button-gps-allow">Allow once</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function JobDetail() {
  const { id } = useParams<{ id: string }>();
  const { state, actions } = usePilot();
  const { session } = useSession();
  const { lang } = useI18n();
  const queryClient = useQueryClient();
  const { activeLive, uid, profile: p, appsMap: myApps, savedIds, usageToday } = useWorkerLiveState();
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
        title="Job not available"
        body="This delivery opening may have closed, paused, or expired."
        action={<Link href="/jobs" className="font-semibold text-primary underline">Back to jobs</Link>}
      />
    );
  }

  const app = myApps.get(job.id);
  const saved = savedIds.includes(job.id);
  const match = session ? evaluateJobMatch(p, job) : null;
  const catLabel = deliveryCategoryLabel(job.delivery_category ?? job.category, lang);
  const empLabel = employmentTypeLabel(job.employment_type ?? 'full_time', lang);
  const modeLabel = deliveryModeLabel(job.delivery_mode ?? job.vehicle, lang);
  const compMode = job.compensation_mode ?? 'monthly';
  const questions = job.screening_questions ?? [];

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
      toast({ title: next ? 'Saved' : 'Removed from saved', description: job.title });
      return;
    }
    if (liveMode && !session) {
      toast({ title: 'Sign in to save jobs', description: 'Create a free worker account to bookmark jobs.' });
      return;
    }
    actions.toggleSave(job.id);
  };

  return (
    <div className="mx-auto max-w-4xl pb-20 md:pb-6">
      <div className="mb-4 flex items-center justify-between gap-2">
        <Link href="/jobs" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground" data-testid="link-back">
          <ArrowLeft className="h-4 w-4" /> All delivery jobs
        </Link>
        <Button variant="ghost" size="sm" onClick={() => setReportOpen(true)} className="text-xs text-muted-foreground hover:text-destructive">
          <Flag className="mr-1.5 h-3.5 w-3.5" /> Report job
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
                  <ShieldCheck className="h-3.5 w-3.5" /> Verified employer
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

        {/* Deterministic Match Card */}
        {match && (
          <div className="mx-5 mb-5 rounded-xl border bg-primary/5 p-4 md:mx-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-primary">Profile Fit: {match.score}/100</span>
              {!match.eligible && (
                <span className="text-xs font-semibold text-destructive">
                  Missing requirement: {match.ineligibilityReasons.join(', ')}
                </span>
              )}
            </div>
            {match.reasons.length > 0 && (
              <p className="mt-1 text-xs text-muted-foreground">Why it fits: {match.reasons.join(' · ')}</p>
            )}
          </div>
        )}

        {/* Explicit Pay & Logistics Spec Grid */}
        <dl className="grid grid-cols-2 gap-px border-y bg-border md:grid-cols-4">
          <div className="bg-card p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {compMode === 'daily' ? 'Daily Pay' : compMode === 'per_order' ? 'Per-Order Variable' : 'Monthly Fixed Pay'}
            </dt>
            <dd className="mt-1 font-bold text-foreground">
              {compMode === 'daily' && job.daily_pay_inr
                ? `${inr(job.daily_pay_inr)} /day`
                : compMode === 'per_order' && job.per_order_pay_inr
                  ? `${inr(job.per_order_pay_inr)} /order (variable)`
                  : salaryRange(job)}
            </dd>
          </div>
          <div className="bg-card p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Delivery Mode</dt>
            <dd className="mt-1 font-semibold flex items-center gap-1">
              <Bike className="h-3.5 w-3.5 text-primary" /> {modeLabel}
            </dd>
          </div>
          <div className="bg-card p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Vehicle &amp; DL</dt>
            <dd className="mt-1 font-semibold">
              {job.company_vehicle_provided ? 'Company provides vehicle' : 'Own vehicle'} · {job.licence_required ? 'DL required' : 'No DL needed'}
            </dd>
          </div>
          <div className="bg-card p-4">
            <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Openings &amp; Closing</dt>
            <dd className="mt-1 font-semibold">{job.openings} slots · {istDate(job.expires_at)} ({Math.max(0, daysLeft(job.expires_at))}d)</dd>
          </div>
        </dl>

        {/* Main Details + Desktop Action Column */}
        <div className="grid gap-6 p-5 md:grid-cols-[1fr_280px] md:p-7">
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-bold">Role &amp; Delivery Route Details</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-foreground/85">{job.description}</p>
            </div>

            <div className="grid gap-3 rounded-xl border bg-muted/20 p-4 text-xs sm:grid-cols-2">
              <div><span className="text-muted-foreground">Shift Timing:</span> <strong>{job.shift_start && job.shift_end ? `${job.shift_start} – ${job.shift_end}` : job.shift}</strong></div>
              <div><span className="text-muted-foreground">Experience:</span> <strong>{job.experience_required || job.experience}</strong></div>
              <div><span className="text-muted-foreground">Fuel / EV Support:</span> <strong>{job.ev_charging_allowance ? 'EV charging allowance' : job.fuel_allowance ? 'Fuel allowance included' : 'Standard base pay'}</strong></div>
              <div><span className="text-muted-foreground">Interview Mode:</span> <strong>{job.interview_mode ? job.interview_mode.replace('_', ' ') : 'In-person / Hub walk-in'}</strong></div>
              {job.reporting_hub && <div className="sm:col-span-2"><span className="text-muted-foreground">Reporting Hub / Zone:</span> <strong>{job.reporting_hub}{job.delivery_zone ? ` · ${job.delivery_zone}` : ''}</strong></div>}
              {job.incentive_summary && <div className="sm:col-span-2"><span className="text-muted-foreground">Incentives / Bonus:</span> <strong>{job.incentive_summary}</strong></div>}
              {job.deductions_note && <div className="sm:col-span-2"><span className="text-muted-foreground">Transparent Deductions / Bag Policy:</span> <strong>{job.deductions_note}</strong></div>}
            </div>

            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-xs">
              <p className="font-bold flex items-center gap-1.5 text-foreground">
                <ShieldAlert className="h-4 w-4 text-amber-600" /> Zero Registration Fee Guarantee
              </p>
              <p className="mt-1 text-muted-foreground">
                Genuine employers on FleetWala never demand deposits, registration payments, or Aadhaar photos in chat. If anyone asks for money, stop immediately and tap <strong>Report job</strong> above.
              </p>
            </div>
          </div>

          {/* Desktop Action Card */}
          <div className="hidden md:block space-y-3">
            {app ? (
              <div className="rounded-xl border bg-muted/40 p-4 text-sm">
                <p className="font-semibold flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-signal" /> Applied {ago(app.created_at)}</p>
                <p className="mt-1 text-xs text-muted-foreground">Current stage: <strong className="capitalize">{app.status.replace('_', ' ')}</strong></p>
                <Link href="/applications" className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-primary underline" data-testid="link-track-application">
                  Track 7-stage status <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            ) : (
              <Button size="lg" className="w-full font-semibold" onClick={() => setApplyOpen(true)} data-testid="button-apply">
                Apply now
              </Button>
            )}
            <Button variant="outline" className="w-full" onClick={toggleSave} data-testid="button-save-detail">
              {saved ? <><BookmarkCheck className="mr-1.5 h-4 w-4 text-primary" /> Saved</> : <><Bookmark className="mr-1.5 h-4 w-4" /> Save for later</>}
            </Button>
            <p className="text-center font-mono text-[11px] text-muted-foreground">{usageToday}/{DAILY_LIMIT} applications today (IST)</p>
          </div>
        </div>
      </div>

      {/* Sticky Mobile CTA */}
      <div className="fixed bottom-16 left-0 right-0 z-20 flex items-center gap-2 border-t bg-card/95 px-4 py-2.5 backdrop-blur md:hidden">
        <Button variant="outline" size="icon" onClick={toggleSave} aria-label="Save job">
          {saved ? <BookmarkCheck className="h-4 w-4 text-primary" /> : <Bookmark className="h-4 w-4" />}
        </Button>
        {app ? (
          <Link href="/applications" className="flex-1 inline-flex h-10 items-center justify-center rounded-md bg-muted text-xs font-semibold">
            Applied · View Status
          </Link>
        ) : (
          <Button className="flex-1 h-10 font-semibold" onClick={() => setApplyOpen(true)}>
            Apply now ({usageToday}/{DAILY_LIMIT})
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
      <PageHeaderLite title="Saved jobs" sub={activeLive ? `${jobs.length} bookmarked to your account` : `${jobs.length} saved on this device`} />
      {jobs.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title="No saved delivery jobs yet"
          body="Bookmark openings you want to compare or apply to later."
          action={<Link href="/jobs" className="font-semibold text-primary underline">Browse delivery jobs</Link>}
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
              {!isLiveJob(j) && <p className="mt-1 text-xs text-muted-foreground">No longer accepting applications.</p>}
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
