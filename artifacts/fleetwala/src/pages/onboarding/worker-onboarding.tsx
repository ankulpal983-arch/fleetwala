import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'wouter';
import {
  AlertCircle, ArrowLeft, ArrowRight, Check, CheckCircle2, Eye, EyeOff,
  Loader2, LocateFixed, MapPin, Save, ShieldCheck, Truck, UserRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LanguageSwitch, PilotChip, Wordmark } from '@/components/shell';
import { cn } from '@/lib/utils';
import { EXPERIENCE } from '@/lib/fixtures';
import { ALL_CITIES, getLocalitiesForCity, getStateForCity } from '@/lib/locations';
import { findNearestSupportedCity, sanitizeNextPath } from '@/lib/rules';
import { DELIVERY_CATEGORIES, DELIVERY_MODES, EMPLOYMENT_TYPES } from '@/lib/taxonomy';
import { useI18n } from '@/lib/i18n';
import { liveMode, useSession } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import { getLiveWorkerProfile, saveLiveWorkerProfileV2 } from '@/lib/repo';
import { useToast } from '@/hooks/use-toast';

const DRAFT_KEY = 'fleetwala.v2.worker_onboarding_draft';
const TOTAL_STEPS = 7;

const STEP_LABELS = [
  'Basic Info',
  'Location & Vehicle',
  'Delivery Roles',
  'Vehicle & DL',
  'Experience & Pay',
  'Privacy',
  'Review',
];

const SHIFTS = ['Morning (6 AM – 2 PM)', 'Day (9 AM – 6 PM)', 'Evening (2 PM – 10 PM)', 'Night (10 PM – 6 AM)', 'Rotational / Flexible'];

export function WorkerOnboardingPage() {
  const [, navigate] = useLocation();
  const { session, user } = useSession();
  const { ready, roleStatus, refreshRole } = useAuth();
  const { lang, setLang } = useI18n();
  const { toast } = useToast();

  useEffect(() => {
    if (liveMode && ready && session && !roleStatus.isAdmin && !roleStatus.phoneVerified) {
      const nextParam = typeof window !== 'undefined'
        ? sanitizeNextPath(new URLSearchParams(window.location.search).get('next'))
        : null;
      const target = nextParam ? `/onboarding/worker?next=${encodeURIComponent(nextParam)}` : '/onboarding/worker';
      navigate(`/verify-mobile?next=${encodeURIComponent(target)}`);
    }
  }, [ready, session, roleStatus.isAdmin, roleStatus.phoneVerified, navigate]);

  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [gpsStatus, setGpsStatus] = useState('');

  // Step 1: Basic Info
  const [firstName, setFirstName] = useState('');
  const [phone, setPhone] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'hi'>(lang);
  const [ageConfirmed, setAgeConfirmed] = useState(true);

  // Step 2: Location & Radius (require explicit selection, never fabricate defaults)
  const [city, setCity] = useState('');
  const [area, setArea] = useState('');
  const [customArea, setCustomArea] = useState('');
  const [pincode, setPincode] = useState('');
  const [preferredRadiusKm, setPreferredRadiusKm] = useState(15);
  const [willingNearby, setWillingNearby] = useState(true);

  // Step 3: Delivery Preferences
  const [preferredCategories, setPreferredCategories] = useState<string[]>(['ecommerce_delivery']);
  const [employmentPref, setEmploymentPref] = useState<string>('full_time');
  const [shiftPref, setShiftPref] = useState<string>('Day (9 AM – 6 PM)');

  // Step 4: Vehicle & DL
  const [vehicleMode, setVehicleMode] = useState<string>('motorcycle');
  const [ownVehicle, setOwnVehicle] = useState(true);
  const [hasDl, setHasDl] = useState(true);

  // Step 5: Experience & Availability
  const [experience, setExperience] = useState('Fresher');
  const [joiningAvail, setJoiningAvail] = useState<'immediate' | 'within_7_days' | 'within_15_days' | 'within_30_days'>('immediate');
  const [expectedPay, setExpectedPay] = useState('18000');
  const [expectedPeriod, setExpectedPeriod] = useState<'monthly' | 'daily' | 'per_order'>('monthly');
  const [available, setAvailable] = useState(true);

  // Step 6: Privacy (Default OFF)
  const [discoverable, setDiscoverable] = useState(false);
  const [allowInvites, setAllowInvites] = useState(false);

  const areasForCity = useMemo(() => getLocalitiesForCity(city), [city]);
  const selectedArea = area === '__custom__' ? customArea.trim() : area;

  // Restore draft or live profile
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (raw) {
        const d = JSON.parse(raw) as Record<string, unknown>;
        if (typeof d.firstName === 'string') setFirstName(d.firstName);
        if (typeof d.city === 'string') setCity(d.city);
        if (typeof d.area === 'string') setArea(d.area);
        if (typeof d.step === 'number' && d.step >= 1 && d.step <= TOTAL_STEPS) setStep(d.step);
      }
    } catch {
      // ignore invalid draft JSON
    }
  }, []);

  useEffect(() => {
    if (user?.user_metadata?.full_name && !firstName) {
      setFirstName(String(user.user_metadata.full_name));
    }
    if (session) {
      getLiveWorkerProfile().then((p) => {
        if (!p) return;
        if (p.full_name || p.first_name) setFirstName(p.full_name || p.first_name);
        if (p.city) setCity(p.city);
        if (p.area) setArea(p.area);
        if (p.pincode) setPincode(p.pincode);
        if (p.experience) setExperience(p.experience);
        if (typeof p.own_vehicle === 'boolean') setOwnVehicle(p.own_vehicle);
        if (typeof p.has_driving_licence === 'boolean') setHasDl(p.has_driving_licence);
        if (typeof p.available === 'boolean') setAvailable(p.available);
        if (typeof p.discoverable === 'boolean') setDiscoverable(p.discoverable);
        if (p.preferred_categories?.length) setPreferredCategories(p.preferred_categories);
        if (p.employment_preference) setEmploymentPref(p.employment_preference);
        if (p.shift_preference) setShiftPref(p.shift_preference);
        if (p.joining_availability) setJoiningAvail(p.joining_availability);
        if (p.expected_earnings_inr) setExpectedPay(String(p.expected_earnings_inr));
        if (p.expected_earnings_period) setExpectedPeriod(p.expected_earnings_period);
        if (p.preferred_radius_km) setPreferredRadiusKm(p.preferred_radius_km);
      });
    }
  }, [session?.user?.id]);

  const vehicleDisplay = useMemo(() => {
    const mode = DELIVERY_MODES.find((m) => m.code === vehicleMode);
    if (!mode) return 'Two-wheeler';
    if (vehicleMode === 'motorcycle' || vehicleMode === 'scooter') return 'Two-wheeler';
    if (vehicleMode === 'ev_two_wheeler') return 'E-bike';
    if (vehicleMode === 'bicycle') return 'Cycle';
    if (vehicleMode === 'three_wheeler' || vehicleMode === 'mini_truck_van') return 'Three-wheeler';
    return 'None';
  }, [vehicleMode]);

  const buildPayload = () => ({
    first_name: firstName.trim() || 'Rider',
    phone: phone.trim() || undefined,
    city,
    state_name: getStateForCity(city),
    area: selectedArea || areasForCity[0] || city,
    pincode: pincode.trim() || undefined,
    experience,
    vehicle: vehicleDisplay,
    own_vehicle: ownVehicle,
    has_driving_licence: hasDl,
    available,
    discoverable,
    preferred_language: preferredLanguage,
    age_confirmed: ageConfirmed,
    preferred_categories: preferredCategories,
    employment_preference: employmentPref,
    shift_preference: shiftPref,
    joining_availability: joiningAvail,
    expected_earnings_inr: Number(expectedPay) > 0 ? Number(expectedPay) : undefined,
    expected_earnings_period: expectedPeriod,
    preferred_radius_km: preferredRadiusKm,
    willing_nearby_areas: willingNearby,
    allow_direct_discovery_invites: allowInvites,
  });

  const handleSaveResumeLater = async () => {
    setSavingDraft(true);
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ step, firstName, city, area: selectedArea }));
    } catch {
      // ignore storage quota errors
    }
    if (session) {
      const res = await saveLiveWorkerProfileV2(buildPayload());
      setSavingDraft(false);
      if (!res.ok) {
        toast({ title: 'Saved locally', description: res.error, variant: 'destructive' });
      } else {
        toast({ title: 'Progress saved', description: 'You can resume your profile setup anytime.' });
      }
    } else {
      setSavingDraft(false);
      toast({ title: 'Draft saved on this device', description: 'Sign in to sync across devices.' });
    }
    navigate('/');
  };

  const handleUseLocation = () => {
    if (!('geolocation' in navigator)) {
      setGpsStatus('Geolocation is not supported on this browser. Choose your city and area manually.');
      return;
    }
    setGpsStatus('Checking nearest delivery hub...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nearest = findNearestSupportedCity(pos.coords.latitude, pos.coords.longitude);
        if (nearest) {
          setCity(nearest.city);
          const locs = getLocalitiesForCity(nearest.city);
          setArea(locs[0] || '');
          setGpsStatus(`Detected nearest hub city: ${nearest.city} (~${Math.round(nearest.distanceKm)} km).`);
        } else {
          setGpsStatus('Could not match a city hub. Select your city below.');
        }
      },
      () => setGpsStatus('Location permission declined. Select your city and locality manually.'),
      { timeout: 8000, maximumAge: 60000 }
    );
  };

  const toggleCategory = (code: string) => {
    setPreferredCategories((prev) =>
      prev.includes(code)
        ? prev.length > 1
          ? prev.filter((c) => c !== code)
          : prev
        : prev.length >= 6
          ? prev
          : [...prev, code]
    );
  };

  const canAdvance = (): boolean => {
    if (step === 1) return firstName.trim().length >= 2 && ageConfirmed;
    if (step === 2) return Boolean(city && selectedArea);
    if (step === 3) return preferredCategories.length > 0;
    return true;
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      setLang(preferredLanguage);
      const res = await saveLiveWorkerProfileV2(buildPayload());
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not save your worker profile. Please retry.');
        setBusy(false);
        return;
      }
      try {
        localStorage.removeItem(DRAFT_KEY);
      } catch {
        // ignore
      }
      await refreshRole();
      toast({ title: 'Worker profile ready', description: 'Showing matched delivery jobs near your hub.' });
      const nextDest = typeof window !== 'undefined'
        ? sanitizeNextPath(new URLSearchParams(window.location.search).get('next'))
        : null;
      navigate(nextDest ?? '/');
    } catch {
      setErrorMsg('Unexpected error saving profile.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-background flex flex-col justify-between">
      <header className="border-b bg-card/95 backdrop-blur px-4 py-3 sticky top-0 z-20">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <Wordmark />
            <PilotChip />
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitch />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={savingDraft}
              onClick={handleSaveResumeLater}
              className="text-xs"
              data-testid="button-save-resume-later"
            >
              <Save className="mr-1 h-3.5 w-3.5" />
              Save &amp; finish later
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 py-8">
        <div className="w-full max-w-2xl mx-auto">
          <div className="mb-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <UserRound className="h-3.5 w-3.5" />
                Step {step} of {TOTAL_STEPS} · {STEP_LABELS[step - 1]}
              </div>
              <span className="text-xs text-muted-foreground">
                Location &amp; Vehicle + Delivery Profile Setup
              </span>
            </div>
            <h1 className="mt-3 text-2xl md:text-3xl font-extrabold tracking-tight" data-testid="heading-worker-onboarding">
              {step === 1 && 'Let’s start with your basic profile'}
              {step === 2 && 'Where do you want delivery work?'}
              {step === 3 && 'Which delivery categories do you prefer?'}
              {step === 4 && 'Vehicle & driving licence details'}
              {step === 5 && 'Experience, earnings & joining timeline'}
              {step === 6 && 'Privacy & candidate visibility'}
              {step === 7 && 'Review your delivery worker card'}
            </h1>

            {/* 7-step progress bar */}
            <div className="mt-4 grid grid-cols-7 gap-1.5" aria-label="Onboarding progress">
              {STEP_LABELS.map((label, i) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => i + 1 < step && setStep(i + 1)}
                  title={label}
                  className={cn(
                    'h-2 rounded-full transition-colors',
                    i + 1 <= step ? 'bg-primary' : 'bg-muted',
                    i + 1 < step && 'cursor-pointer hover:bg-primary/80'
                  )}
                />
              ))}
            </div>
          </div>

          <div className="rise rounded-2xl border bg-card p-5 md:p-7 shadow-sm">
            {errorMsg && (
              <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive" role="alert">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form
              onSubmit={
                step < TOTAL_STEPS
                  ? (e) => {
                      e.preventDefault();
                      if (canAdvance()) setStep((s) => Math.min(TOTAL_STEPS, s + 1));
                    }
                  : handleComplete
              }
              className="space-y-5"
            >
              {step === 1 && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="worker-fullname" className="text-xs font-medium">First / Display Name</Label>
                    <Input
                      id="worker-fullname"
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="e.g. Ramesh"
                      required
                      className="h-10 text-sm"
                      data-testid="input-onboarding-name"
                    />
                    <p className="text-[11px] text-muted-foreground">
                      Only your display name, locality, and experience are shown to employers. No Aadhaar or ID card numbers are ever requested.
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Verified Mobile Number</Label>
                      <div className="flex h-10 items-center justify-between rounded-md border bg-muted/30 px-3 text-xs">
                        {roleStatus.phoneVerified ? (
                          <span className="inline-flex items-center gap-1.5 font-semibold text-signal">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            {roleStatus.verifiedPhoneMasked || 'Verified via OTP'}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">Required via SMS OTP before applying</span>
                        )}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="worker-lang" className="text-xs font-medium">Preferred Language</Label>
                      <Select
                        value={preferredLanguage}
                        onValueChange={(v) => {
                          const next = v as 'en' | 'hi';
                          setPreferredLanguage(next);
                          setLang(next);
                        }}
                      >
                        <SelectTrigger id="worker-lang" className="h-10 text-sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="en">English</SelectItem>
                          <SelectItem value="hi">हिन्दी (Hindi)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 rounded-xl border bg-muted/20 p-3 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={ageConfirmed}
                      onChange={(e) => setAgeConfirmed(e.target.checked)}
                      required
                      className="mt-0.5 h-4 w-4 rounded"
                    />
                    <span>I confirm that I am 18 years or older and eligible for delivery work in India.</span>
                  </label>
                </>
              )}

              {step === 2 && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-primary/5 p-3">
                    <div className="text-xs">
                      <p className="font-semibold text-foreground flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-primary" /> Location &amp; Vehicle Hub Match
                      </p>
                      <p className="text-muted-foreground">Used locally on this device to match jobs within your preferred radius.</p>
                    </div>
                    <Button type="button" size="sm" variant="outline" onClick={handleUseLocation} className="text-xs">
                      <LocateFixed className="mr-1.5 h-3.5 w-3.5" /> Detect City
                    </Button>
                  </div>
                  {gpsStatus && <p className="text-xs text-primary font-medium" role="status">{gpsStatus}</p>}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="worker-city" className="text-xs font-medium">City / Metro Hub</Label>
                      <Select value={city} onValueChange={(v) => { setCity(v); setArea(getLocalitiesForCity(v)[0] || '__custom__'); }}>
                        <SelectTrigger id="worker-city" className="h-10 text-sm" data-testid="select-onboarding-city">
                          <SelectValue placeholder="Select city" />
                        </SelectTrigger>
                        <SelectContent>
                          {ALL_CITIES.map((c) => (
                            <SelectItem key={c} value={c}>{c}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="worker-area" className="text-xs font-medium">Locality / Area in {city}</Label>
                      <Select value={area} onValueChange={setArea}>
                        <SelectTrigger id="worker-area" className="h-10 text-sm" data-testid="select-onboarding-area">
                          <SelectValue placeholder="Select area" />
                        </SelectTrigger>
                        <SelectContent>
                          {areasForCity.map((a) => (
                            <SelectItem key={a} value={a}>{a}</SelectItem>
                          ))}
                          <SelectItem value="__custom__">Other area / locality...</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {area === '__custom__' && (
                    <div className="space-y-1.5">
                      <Label htmlFor="worker-custom-area" className="text-xs font-medium">Enter Locality Name</Label>
                      <Input
                        id="worker-custom-area"
                        value={customArea}
                        onChange={(e) => setCustomArea(e.target.value)}
                        placeholder="e.g. Sector 14 Dwarka"
                        required
                      />
                    </div>
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="worker-pincode" className="text-xs font-medium">PIN Code (Optional)</Label>
                      <Input
                        id="worker-pincode"
                        inputMode="numeric"
                        maxLength={6}
                        value={pincode}
                        onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                        placeholder="e.g. 110075"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="worker-radius" className="text-xs font-medium">Preferred Travel Radius</Label>
                      <Select value={String(preferredRadiusKm)} onValueChange={(v) => setPreferredRadiusKm(Number(v))}>
                        <SelectTrigger id="worker-radius" className="h-10 text-sm">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {[5, 10, 15, 25, 40].map((r) => (
                            <SelectItem key={r} value={String(r)}>Within {r} km</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border p-3 bg-muted/20">
                    <div>
                      <Label htmlFor="willing-nearby" className="text-xs font-medium cursor-pointer">Include nearby zones in {city}</Label>
                      <p className="text-[11px] text-muted-foreground">Recommended so you do not miss hubs 3–8 km away.</p>
                    </div>
                    <Switch id="willing-nearby" checked={willingNearby} onCheckedChange={setWillingNearby} />
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <div className="space-y-2">
                    <Label className="text-xs font-medium">Preferred Delivery Categories (Select up to 6)</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {DELIVERY_CATEGORIES.map((cat) => {
                        const active = preferredCategories.includes(cat.code);
                        return (
                          <button
                            key={cat.code}
                            type="button"
                            onClick={() => toggleCategory(cat.code)}
                            aria-pressed={active}
                            className={cn(
                              'rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-colors',
                              active ? 'border-primary bg-primary/10 text-primary font-semibold' : 'bg-card hover:bg-muted'
                            )}
                            data-testid={`button-cat-${cat.code}`}
                          >
                            {lang === 'hi' ? cat.labelHi : cat.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Preferred Employment Type</Label>
                      <Select value={employmentPref} onValueChange={setEmploymentPref}>
                        <SelectTrigger className="h-10 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {EMPLOYMENT_TYPES.map((t) => (
                            <SelectItem key={t.code} value={t.code}>{lang === 'hi' ? t.labelHi : t.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Preferred Shift</Label>
                      <Select value={shiftPref} onValueChange={setShiftPref}>
                        <SelectTrigger className="h-10 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {SHIFTS.map((s) => (
                            <SelectItem key={s} value={s}>{s}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </>
              )}

              {step === 4 && (
                <>
                  <div className="space-y-2">
                    <Label className="text-xs font-medium flex items-center gap-1.5">
                      <Truck className="h-3.5 w-3.5 text-primary" /> Delivery Mode / Vehicle You Can Operate
                    </Label>
                    <div className="grid grid-cols-2 gap-2">
                      {DELIVERY_MODES.map((m) => {
                        const active = vehicleMode === m.code;
                        return (
                          <button
                            key={m.code}
                            type="button"
                            onClick={() => {
                              setVehicleMode(m.code);
                              if (!m.requiresLicenceDefault) setHasDl(false);
                            }}
                            className={cn(
                              'rounded-xl border px-3 py-2.5 text-left text-xs font-medium transition-colors',
                              active ? 'border-primary bg-primary/10 text-primary font-semibold' : 'bg-card hover:bg-muted'
                            )}
                          >
                            {lang === 'hi' ? m.labelHi : m.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border p-3 bg-muted/20">
                    <div>
                      <Label htmlFor="own-vehicle" className="text-xs font-medium cursor-pointer">I own this vehicle</Label>
                      <p className="text-[11px] text-muted-foreground">Qualifies you for fuel/EV allowance listings.</p>
                    </div>
                    <Switch id="own-vehicle" checked={ownVehicle} onCheckedChange={setOwnVehicle} data-testid="switch-onboarding-own-vehicle" />
                  </div>

                  <div className="flex items-center justify-between rounded-xl border p-3 bg-muted/20">
                    <div>
                      <Label htmlFor="has-dl" className="text-xs font-medium cursor-pointer">I hold a valid Indian Driving Licence</Label>
                      <p className="text-[11px] text-muted-foreground">Boolean check only — never upload DL photos or numbers here.</p>
                    </div>
                    <Switch id="has-dl" checked={hasDl} onCheckedChange={setHasDl} data-testid="switch-onboarding-dl" />
                  </div>
                </>
              )}

              {step === 5 && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="worker-experience" className="text-xs font-medium">Delivery Experience</Label>
                      <Select value={experience} onValueChange={setExperience}>
                        <SelectTrigger id="worker-experience" className="h-10 text-sm" data-testid="select-onboarding-experience">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {EXPERIENCE.map((exp) => (
                            <SelectItem key={exp} value={exp}>{exp}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="worker-joining" className="text-xs font-medium">When Can You Join?</Label>
                      <Select value={joiningAvail} onValueChange={(v) => setJoiningAvail(v as typeof joiningAvail)}>
                        <SelectTrigger id="worker-joining" className="h-10 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="immediate">Immediately / This week</SelectItem>
                          <SelectItem value="within_7_days">Within 7 days</SelectItem>
                          <SelectItem value="within_15_days">Within 15 days</SelectItem>
                          <SelectItem value="within_30_days">Within 30 days</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="worker-pay" className="text-xs font-medium">Expected Earnings (₹)</Label>
                      <Input
                        id="worker-pay"
                        type="number"
                        min={10}
                        step={50}
                        value={expectedPay}
                        onChange={(e) => setExpectedPay(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="worker-pay-period" className="text-xs font-medium">Pay Period</Label>
                      <Select value={expectedPeriod} onValueChange={(v) => setExpectedPeriod(v as typeof expectedPeriod)}>
                        <SelectTrigger id="worker-pay-period" className="h-10 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="monthly">Per Month</SelectItem>
                          <SelectItem value="daily">Per Day</SelectItem>
                          <SelectItem value="per_order">Per Order</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border p-3 bg-muted/20">
                    <div>
                      <Label htmlFor="available-now" className="text-xs font-medium cursor-pointer">Actively looking for work</Label>
                      <p className="text-[11px] text-muted-foreground">Marks you ready for immediate dispatch hiring.</p>
                    </div>
                    <Switch id="available-now" checked={available} onCheckedChange={setAvailable} data-testid="switch-onboarding-available" />
                  </div>
                </>
              )}

              {step === 6 && (
                <div className="space-y-4">
                  <div className={cn(
                    'rounded-xl border-2 p-4 transition-all',
                    discoverable ? 'border-primary/50 bg-primary/5' : 'border-dashed border-border bg-muted/20'
                  )}>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-1.5 font-bold text-xs text-foreground">
                          {discoverable ? <Eye className="h-4 w-4 text-primary" /> : <EyeOff className="h-4 w-4 text-muted-foreground" />}
                          Allow verified employers to find me in Candidate Search
                        </div>
                        <p className="text-[11px] text-muted-foreground mt-1 leading-relaxed">
                          <strong>Off by default.</strong> When enabled, verified logistics employers only see an anonymised card (Area, Experience, Vehicle, DL Yes/No). Your name, phone number, and account email stay completely private.
                        </p>
                      </div>
                      <Switch
                        id="discoverable-toggle"
                        checked={discoverable}
                        onCheckedChange={setDiscoverable}
                        data-testid="switch-onboarding-discoverable"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-xl border p-3 bg-muted/20">
                    <div>
                      <Label htmlFor="allow-invites" className="text-xs font-medium cursor-pointer">Receive matching job invites (Opt-in)</Label>
                      <p className="text-[11px] text-muted-foreground">Only when discoverability is on. You choose which invitations to accept.</p>
                    </div>
                    <Switch id="allow-invites" checked={allowInvites} onCheckedChange={setAllowInvites} disabled={!discoverable} />
                  </div>

                  <div className="rounded-xl border border-signal/30 bg-signal/5 p-3 text-xs text-foreground flex items-start gap-2">
                    <ShieldCheck className="h-4 w-4 shrink-0 text-signal mt-0.5" />
                    <span>Zero fees policy: FleetWala never asks workers for security deposits, ID scans, or phone numbers on public pages.</span>
                  </div>
                </div>
              )}

              {step === 7 && (
                <div className="space-y-4">
                  <div className="rounded-xl border bg-muted/25 p-4 space-y-2 text-xs">
                    <p className="font-bold text-sm flex items-center gap-1.5">
                      <CheckCircle2 className="h-4 w-4 text-signal" /> Profile Preview
                    </p>
                    <dl className="grid grid-cols-2 gap-2 pt-1">
                      <div><dt className="text-muted-foreground">Display Name</dt><dd className="font-semibold">{firstName}</dd></div>
                      <div><dt className="text-muted-foreground">Location</dt><dd className="font-semibold">{selectedArea}, {city}</dd></div>
                      <div><dt className="text-muted-foreground">Vehicle</dt><dd className="font-semibold">{vehicleDisplay} {ownVehicle ? '(Owned)' : '(Company)'}</dd></div>
                      <div><dt className="text-muted-foreground">Driving Licence</dt><dd className="font-semibold">{hasDl ? 'Yes' : 'No'}</dd></div>
                      <div><dt className="text-muted-foreground">Experience</dt><dd className="font-semibold">{experience}</dd></div>
                      <div><dt className="text-muted-foreground">Discoverability</dt><dd className="font-semibold">{discoverable ? 'ON (Verified only)' : 'OFF (Apply only)'}</dd></div>
                    </dl>
                  </div>
                </div>
              )}

              {/* Footer navigation */}
              <div className="pt-2 flex items-center justify-between border-t">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={step === 1}
                  onClick={() => setStep((s) => Math.max(1, s - 1))}
                  className="text-xs"
                >
                  <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Back
                </Button>

                {step < TOTAL_STEPS ? (
                  <Button
                    type="submit"
                    disabled={!canAdvance()}
                    className="font-semibold text-xs h-10 px-6"
                    data-testid="button-onboarding-next"
                  >
                    Continue <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    disabled={busy}
                    className="font-semibold text-xs h-10 px-6"
                    data-testid="button-onboarding-complete"
                  >
                    {busy ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Saving profile...
                      </>
                    ) : (
                      <>
                        <Check className="mr-1.5 h-4 w-4" />
                        Complete &amp; Find Delivery Jobs
                      </>
                    )}
                  </Button>
                )}
              </div>
            </form>
          </div>
        </div>
      </main>

      <footer className="border-t py-4 text-center text-xs text-muted-foreground px-4">
        <span>FleetWala &copy; 2026. Data protection conforms to Digital Personal Data Protection Act 2023.</span>
      </footer>
    </div>
  );
}
