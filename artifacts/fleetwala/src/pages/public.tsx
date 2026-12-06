import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import {
  ArrowRight, EyeOff, Lock, Mail, MapPin, Phone, ShieldCheck, Settings2, Building2,
  Github, AlertCircle, CheckCircle2, Info, Search, Bike, Package, Clock,
  UserRound, ChevronDown, Check, Briefcase, LocateFixed, Menu, X, LifeBuoy,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { LanguageSwitch, PilotChip, Wordmark } from '@/components/shell';
import { JobCard } from '@/components/job-card';
import { DELIVERY_CATEGORIES, EMPLOYMENT_TYPES } from '@/lib/taxonomy';
import { ALL_CITIES, normalizeCityAlias, saveAnonLocation } from '@/lib/locations';
import { findNearestSupportedCity, isValidCoordinate } from '@/lib/rules';
import { getLiveJobs } from '@/lib/repo';
import { useI18n } from '@/lib/i18n';
import type { Job } from '@/lib/types';
import { cn } from '@/lib/utils';
import {
  gate, liveRequested, normalizeIndianPhone, sendPhoneOtp, signOut,
  supabaseConfigured, useSession, verifyPhoneOtp, signInWithEmail, signUpWithEmail,
  signInWithOAuth, resetPasswordForEmail, updateUserPassword,
} from '@/lib/supabase';
import heroImg from '@/assets/hero-street.webp';

function PublicHeader() {
  const { t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b bg-card/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-1.5 px-2.5 sm:gap-2 sm:px-4">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <Wordmark />
          <div className="hidden lg:block"><PilotChip /></div>
        </div>

        {/* Desktop Single-Line Navigation */}
        <nav className="hidden md:flex items-center gap-2 text-sm" aria-label="Primary navigation">
          <Link
            href="/"
            className="inline-flex h-9 items-center rounded-md px-3 font-medium text-foreground/85 hover:bg-muted whitespace-nowrap"
            data-testid="link-find-jobs"
          >
            {t('navFindJobs')}
          </Link>
          <Link
            href="/signup?role=employer"
            className="inline-flex h-9 items-center rounded-md px-3 font-medium text-foreground/85 hover:bg-muted whitespace-nowrap"
          >
            {t('forEmployers')}
          </Link>
          <Link
            href="/help"
            className="inline-flex h-9 items-center rounded-md px-3 font-medium text-foreground/85 hover:bg-muted whitespace-nowrap"
          >
            {t('navHelp')}
          </Link>
          <LanguageSwitch />
          <Link
            href="/login"
            className="inline-flex h-9 items-center rounded-md bg-primary px-3.5 font-semibold text-primary-foreground hover:bg-primary/90 whitespace-nowrap"
            data-testid="link-signin"
          >
            {t('signIn')}
          </Link>
        </nav>

        {/* Compact Mobile Controls + Menu Drawer (No wrapping at 320px–414px) */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 md:hidden">
          <LanguageSwitch />
          <Link
            href="/login"
            className="inline-flex h-8 sm:h-9 items-center rounded-md bg-primary px-2 sm:px-2.5 text-[11px] sm:text-xs font-semibold text-primary-foreground hover:bg-primary/90 whitespace-nowrap"
            data-testid="link-signin"
          >
            {t('signIn')}
          </Link>
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8 sm:h-9 sm:w-9 shrink-0"
                aria-label={t('openMenu')}
                data-testid="button-mobile-menu"
              >
                <Menu className="h-4 w-4" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[270px] sm:w-[320px]">
              <SheetHeader>
                <SheetTitle className="text-left">FleetWala</SheetTitle>
              </SheetHeader>
              <nav className="mt-5 flex flex-col gap-2" aria-label="Mobile menu">
                <Link
                  href="/"
                  onClick={() => setMenuOpen(false)}
                  className="flex h-11 items-center gap-2.5 rounded-lg border bg-card px-3 text-sm font-medium hover:bg-muted"
                  data-testid="link-find-jobs-mobile"
                >
                  <Search className="h-4 w-4 text-primary" />
                  <span>{t('navFindJobs')}</span>
                </Link>
                <Link
                  href="/jobs"
                  onClick={() => setMenuOpen(false)}
                  className="flex h-11 items-center gap-2.5 rounded-lg border bg-card px-3 text-sm font-medium hover:bg-muted"
                >
                  <MapPin className="h-4 w-4 text-primary" />
                  <span>{t('browseAllOpenings')}</span>
                </Link>
                <Link
                  href="/signup?role=employer"
                  onClick={() => setMenuOpen(false)}
                  className="flex h-11 items-center gap-2.5 rounded-lg border bg-card px-3 text-sm font-medium hover:bg-muted"
                >
                  <Building2 className="h-4 w-4 text-primary" />
                  <span>{t('forEmployers')}</span>
                </Link>
                <Link
                  href="/help"
                  onClick={() => setMenuOpen(false)}
                  className="flex h-11 items-center gap-2.5 rounded-lg border bg-card px-3 text-sm font-medium hover:bg-muted"
                >
                  <LifeBuoy className="h-4 w-4 text-primary" />
                  <span>{t('navHelp')}</span>
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMenuOpen(false)}
                  className="mt-2 flex h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"
                >
                  {t('register')}
                </Link>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}

const MAJOR_DELIVERY_CITIES = [
  'Delhi NCR', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Pune', 'Chennai',
  'Kolkata', 'Ahmedabad', 'Jaipur', 'Lucknow', 'Surat', 'Chandigarh',
];

const LANDING_FAQS = {
  en: [
    {
      q: 'Does FleetWala charge any registration fee or commission from workers?',
      a: 'No. Searching, applying, and interviewing on FleetWala is free for workers. Genuine employers never ask for upfront security deposits or registration fees—if anyone asks for money, report the job immediately.',
    },
    {
      q: 'Is my phone number publicly displayed on my profile?',
      a: 'No. Your phone number is never shown publicly. You stay in control of your profile visibility and can message recruiters directly inside FleetWala after your application moves forward.',
    },
    {
      q: 'Do I need to upload Aadhaar or PAN cards to apply?',
      a: 'No. FleetWala does not ask delivery workers to upload Aadhaar or PAN cards. You only share basic work details like city, area, vehicle type, and whether you hold a driving licence.',
    },
    {
      q: 'What types of jobs are available on FleetWala?',
      a: 'FleetWala focuses exclusively on pickup and delivery roles: food delivery, grocery delivery, quick-commerce riders, e-commerce parcel riders, courier delivery, medicine delivery, bicycle and EV riders, and goods delivery drivers.',
    },
    {
      q: 'How are employers checked on the platform?',
      a: 'Employers register with their legal business name, hiring city, and contact details before submitting jobs for review. Organizations that pass verification display a Verified employer label.',
    },
  ],
  hi: [
    {
      q: 'क्या FleetWala कामगारों से कोई रजिस्ट्रेशन फीस या कमीशन लेता है?',
      a: 'नहीं। FleetWala पर जॉब खोजना, आवेदन करना और इंटरव्यू देना पूरी तरह मुफ्त है। असली नियोक्ता कभी सिक्योरिटी डिपॉजिट या जॉइनिंग फीस नहीं मांगते—यदि कोई पैसे मांगे तो तुरंत रिपोर्ट करें।',
    },
    {
      q: 'क्या मेरा फ़ोन नंबर सभी नियोक्ताओं को दिखाई देता है?',
      a: 'नहीं। आपका फ़ोन नंबर सार्वजनिक रूप से नहीं दिखाया जाता। आवेदन आगे बढ़ने पर आप सीधे FleetWala चैट में बात कर सकते हैं।',
    },
    {
      q: 'क्या आवेदन करने के लिए आधार या पैन कार्ड अपलोड करना ज़रूरी है?',
      a: 'नहीं। FleetWala पर आधार या पैन कार्ड अपलोड करने की ज़रूरत नहीं है। आपको बस अपना शहर, इलाका, गाड़ी का प्रकार और ड्राइविंग लाइसेंस की जानकारी देनी होती है।',
    },
    {
      q: 'FleetWala पर किस तरह की जॉब्स मिलती हैं?',
      a: 'FleetWala केवल डिलीवरी काम के लिए है: फूड डिलीवरी, ग्रॉसरी डिलीवरी, क्विक कॉमर्स राइडर, पार्सल और कूरियर डिलीवरी, दवा डिलीवरी, साइकिल व EV राइडर और माल डिलीवरी ड्राइवर।',
    },
    {
      q: 'नियोक्ताओं की जांच कैसे होती है?',
      a: 'नियोक्ता अपनी कंपनी का नाम, शहर और संपर्क विवरण देते हैं। सत्यापन पूरा करने वाले नियोक्ताओं के नाम के आगे “सत्यापित नियोक्ता” बैज दिखता है।',
    },
  ],
};

export function Welcome() {
  const [, navigate] = useLocation();
  const { lang, t } = useI18n();
  const [city, setCity] = useState('');
  const [cat, setCat] = useState('');
  const [liveJobs, setLiveJobs] = useState<Job[]>([]);
  const [jobsLoading, setJobsLoading] = useState(true);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [gpsOpen, setGpsOpen] = useState(false);
  const [gpsNote, setGpsNote] = useState('');

  useEffect(() => {
    let active = true;
    getLiveJobs()
      .then((jobs) => {
        if (active) setLiveJobs(jobs.slice(0, 6));
      })
      .catch(() => {
        if (active) setLiveJobs([]);
      })
      .finally(() => {
        if (active) setJobsLoading(false);
      });
    return () => { active = false; };
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const qs = new URLSearchParams();
    const cleanCity = city.trim();
    if (cleanCity) {
      const canonical = normalizeCityAlias(cleanCity);
      saveAnonLocation({ city: canonical || cleanCity });
      qs.set('city', cleanCity);
    }
    if (cat) qs.set('cat', cat);
    const suffix = qs.toString();
    navigate(suffix ? `/?${suffix}` : '/');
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
        if (matched) {
          setCity(matched.city);
          saveAnonLocation({ city: matched.city });
          setGpsNote(
            lang === 'hi'
              ? `आपके पास का शहर चुना गया: ${matched.city}`
              : `Selected nearby city: ${matched.city}`
          );
        } else {
          setGpsNote(t('gpsOutOfRange'));
        }
      },
      () => setGpsNote(t('gpsDenied')),
      { timeout: 10000, maximumAge: 60000 }
    );
  };

  const faqs = LANDING_FAQS[lang];

  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <PublicHeader />

      {/* Mobile-First Hero Header + Wide Responsive Search Bar */}
      <section className="mx-auto max-w-6xl px-4 pb-6 pt-4 lg:pb-10 lg:pt-10">
        <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
          <div className="rise">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-semibold text-primary">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>{t('deliveryHiringBadge')}</span>
            </div>

            <h1 className="mt-3 font-display text-3xl font-extrabold leading-[1.1] tracking-tight sm:text-4xl lg:text-5xl">
              {t('heroHeadline')}
            </h1>

            <p className="mt-3 max-w-xl text-sm text-muted-foreground sm:text-base">
              {t('heroSubtitle')}
            </p>

            {/* Quick Role Entry Links */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <Link
                href="/"
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 whitespace-nowrap"
                data-testid="link-hero-find"
              >
                <UserRound className="h-4 w-4 shrink-0" />
                {t('ctaWantJob')}
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
              <Link
                href="/signup?role=employer"
                className="inline-flex h-10 items-center gap-2 rounded-lg border bg-card px-4 text-sm font-semibold text-foreground hover:bg-muted whitespace-nowrap"
                data-testid="link-hero-employer"
              >
                <Building2 className="h-4 w-4 shrink-0 text-primary" />
                {t('ctaHireWorkers')}
              </Link>
            </div>
          </div>

          {/* Desktop Hero Visual Only (hidden on mobile so jobs stay above the fold) */}
          <div className="rise hidden lg:block" style={{ animationDelay: '80ms' }}>
            <img
              src={heroImg}
              alt={lang === 'hi' ? 'भारतीय डिलीवरी राइडर' : 'Delivery partner in an Indian city'}
              className="aspect-[16/10] w-full rounded-2xl border bg-card object-cover shadow-md"
            />
            <div className="mt-3 grid grid-cols-3 gap-2">
              {[
                { icon: ShieldCheck, title: t('trustTitle1'), sub: t('trustSub1') },
                { icon: EyeOff, title: t('trustTitle2'), sub: t('trustSub2') },
                { icon: MapPin, title: t('trustTitle3'), sub: t('trustSub3') },
              ].map((item) => (
                <div key={item.title} className="rounded-xl border bg-card p-2.5 shadow-xs">
                  <item.icon className="h-4 w-4 text-primary" />
                  <p className="mt-1 text-xs font-bold leading-snug">{item.title}</p>
                  <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">{item.sub}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Full-Width Search Bar (City ~42%, Category ~33%, Button remaining) — zero clipping at 1440px */}
        <form onSubmit={handleSearch} className="mt-6 rounded-2xl border bg-card p-3.5 shadow-sm" data-testid="form-landing-search">
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
              <Input
                list="landing-cities"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder={t('enterCityPlaceholder')}
                className="h-11 pl-9 pr-8 text-sm"
                aria-label={t('enterCityPlaceholder')}
                data-testid="input-landing-city"
              />
              {city && (
                <button
                  type="button"
                  onClick={() => setCity('')}
                  aria-label={t('clearLocation')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
              <datalist id="landing-cities">
                {ALL_CITIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div className="md:col-span-4">
              <select
                value={cat}
                onChange={(e) => setCat(e.target.value)}
                aria-label={t('allCategories')}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                data-testid="select-landing-category"
              >
                <option value="">{t('allCategories')}</option>
                {DELIVERY_CATEGORIES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {lang === 'hi' ? item.labelHi : item.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-3">
              <Button type="submit" className="h-11 w-full px-4 text-sm font-semibold whitespace-nowrap" data-testid="button-landing-search">
                <Search className="mr-1.5 h-4 w-4 shrink-0" />
                {t('ctaFindJobs')}
              </Button>
            </div>
          </div>

          {/* Location shortcuts + GPS */}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setGpsOpen(true)}
              className="inline-flex h-8 items-center gap-1 rounded-full border bg-background px-3 font-medium text-primary hover:bg-primary/5"
              data-testid="button-landing-gps"
            >
              <LocateFixed className="h-3.5 w-3.5 shrink-0" />
              {t('useCurrentLocation')}
            </button>
            <div className="flex flex-wrap items-center gap-1.5">
              {MAJOR_DELIVERY_CITIES.slice(0, 6).map((hubCity) => (
                <button
                  key={hubCity}
                  type="button"
                  onClick={() => {
                    saveAnonLocation({ city: hubCity });
                    navigate(`/?city=${encodeURIComponent(hubCity)}`);
                  }}
                  className="inline-flex h-8 items-center rounded-full border bg-muted/40 px-2.5 text-xs font-medium hover:border-primary/40 hover:bg-primary/5"
                >
                  {hubCity}
                </button>
              ))}
            </div>
          </div>
          {gpsNote && <p className="mt-2 text-xs font-medium text-primary" role="status">{gpsNote}</p>}
        </form>
      </section>

      {/* Compact Delivery Category Shortcuts */}
      <section className="mx-auto max-w-6xl px-4 pb-6">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-base font-bold sm:text-lg">{t('categoriesTitle')}</h2>
          <Link href="/jobs" className="text-xs font-semibold text-primary hover:underline whitespace-nowrap">
            {t('browseAllOpenings')} →
          </Link>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1 md:grid md:grid-cols-4 md:overflow-visible">
          {DELIVERY_CATEGORIES.slice(0, 8).map((category) => (
            <Link
              key={category.code}
              href={`/?cat=${encodeURIComponent(category.code)}`}
              className="flex shrink-0 items-center gap-2 rounded-xl border bg-card px-3 py-2.5 text-xs font-medium transition-colors hover:border-primary/40 hover:bg-primary/5 sm:text-sm"
            >
              <Package className="h-4 w-4 shrink-0 text-primary" />
              <span className="truncate">{lang === 'hi' ? category.labelHi : category.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* Recent Approved Delivery Jobs (Directly visible cleanly on mobile & desktop) */}
      <section className="border-y bg-card/60 py-10">
        <div className="mx-auto max-w-6xl px-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{t('recentDeliveryJobs')}</h2>
              <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">{t('freeBadge')}</p>
            </div>
            <Link href="/" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline whitespace-nowrap">
              {t('browseAllOpenings')} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {jobsLoading ? (
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="h-48 animate-pulse rounded-xl border bg-muted/40" />
              ))}
            </div>
          ) : liveJobs.length > 0 ? (
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {liveJobs.map((job, idx) => (
                <JobCard key={job.id} job={job} saved={false} onToggleSave={() => navigate(`/login?next=${encodeURIComponent(`/jobs/${job.id}`)}`)} index={idx} />
              ))}
            </div>
          ) : (
            <div className="mt-5 rounded-xl border bg-card p-6 text-center">
              <p className="text-sm font-semibold">{t('noApprovedJobsTitle')}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t('noApprovedJobsBody')}</p>
              <Link
                href="/"
                className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground"
              >
                {t('browseAllOpenings')} <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* Shifts & Cities */}
      <section className="mx-auto max-w-6xl px-4 py-10">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border bg-card p-5">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <Clock className="h-4 w-4 text-primary" /> {t('employmentTypesTitle')}
            </h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {EMPLOYMENT_TYPES.map((type) => (
                <Link
                  key={type.code}
                  href={`/?empType=${encodeURIComponent(type.code)}`}
                  className="rounded-full border bg-background px-3 py-1 text-xs font-medium hover:border-primary/40 hover:text-primary"
                >
                  {lang === 'hi' ? type.labelHi : type.label}
                </Link>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border bg-card p-5">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <MapPin className="h-4 w-4 text-primary" /> {t('popularCitiesTitle')}
            </h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {MAJOR_DELIVERY_CITIES.map((hubCity) => (
                <Link
                  key={hubCity}
                  href={`/?city=${encodeURIComponent(hubCity)}`}
                  onClick={() => saveAnonLocation({ city: hubCity })}
                  className="rounded-full border bg-background px-3 py-1 text-xs font-medium hover:border-primary/40 hover:text-primary"
                >
                  {hubCity}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="border-y bg-card/60 py-10">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="text-center text-2xl font-bold tracking-tight">{t('howItWorksTitle')}</h2>
          <div className="mt-6 grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border bg-card p-6">
              <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <Bike className="h-3.5 w-3.5" /> {t('forWorkersTitle')}
              </div>
              <ol className="mt-4 space-y-3 text-sm">
                {[t('workerStep1'), t('workerStep2'), t('workerStep3')].map((stepText, idx) => (
                  <li key={idx} className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{idx + 1}</span>
                    <span>{stepText}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div className="rounded-2xl border bg-card p-6">
              <div className="inline-flex items-center gap-2 rounded-full bg-signal/15 px-3 py-1 text-xs font-semibold text-signal">
                <Briefcase className="h-3.5 w-3.5" /> {t('forEmployersTitle')}
              </div>
              <ol className="mt-4 space-y-3 text-sm">
                {[t('employerStep1'), t('employerStep2'), t('employerStep3')].map((stepText, idx) => (
                  <li key={idx} className="flex gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-signal text-xs font-bold text-white">{idx + 1}</span>
                    <span>{stepText}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* Trust & Safety */}
      <section className="mx-auto max-w-6xl px-4 py-10">
        <div className="grid gap-4 rounded-2xl border bg-sidebar p-6 text-sidebar-foreground md:grid-cols-3 md:p-8">
          <div className="flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 shrink-0 text-accent" />
            <div>
              <h3 className="text-sm font-bold">{t('trustTitle1')}</h3>
              <p className="mt-1 text-xs text-sidebar-foreground/75">{t('trustSub1')}</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Lock className="h-5 w-5 shrink-0 text-accent" />
            <div>
              <h3 className="text-sm font-bold">{t('trustTitle2')}</h3>
              <p className="mt-1 text-xs text-sidebar-foreground/75">{t('trustSub2')}</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Check className="h-5 w-5 shrink-0 text-accent" />
            <div>
              <h3 className="text-sm font-bold">{t('trustTitle3')}</h3>
              <p className="mt-1 text-xs text-sidebar-foreground/75">{t('trustSub3')}</p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Accordion */}
      <section className="mx-auto max-w-3xl px-4 pb-12">
        <h2 className="text-center text-2xl font-bold tracking-tight">{t('faqTitle')}</h2>
        <div className="mt-6 space-y-2.5">
          {faqs.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q} className="rounded-xl border bg-card">
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-semibold"
                >
                  <span>{item.q}</span>
                  <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', isOpen && 'rotate-180')} />
                </button>
                {isOpen && (
                  <div className="border-t px-4 py-3 text-xs leading-relaxed text-muted-foreground">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-muted-foreground">
          <span>{t('footerTagline')}</span>
          <div className="flex flex-wrap gap-4">
            <Link href="/" className="hover:underline">{t('navFindJobs')}</Link>
            <Link href="/help" className="hover:underline">{t('navHelp')}</Link>
            <Link href="/support" className="hover:underline">{t('supportWord')}</Link>
            <Link href="/terms" className="hover:underline">{t('termsWord')}</Link>
            <Link href="/privacy" className="hover:underline">{t('privacyWord')}</Link>
          </div>
        </div>
      </footer>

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

function ConfigMissing() {
  return (
    <div className="rounded-xl border-2 border-dashed border-plate bg-plate/10 p-5 text-sm" role="status" data-testid="status-auth-not-configured">
      <p className="flex items-center gap-2 font-bold"><Settings2 className="h-4 w-4" />Sign-in is not configured yet</p>
      <p className="mt-2 text-muted-foreground">Add these environment variables to enable Supabase sign-in. FleetWala never simulates OTP or sign-in.</p>
      <pre className="mt-3 overflow-x-auto rounded-md bg-tarmac p-3 font-mono text-xs text-sidebar-foreground">VITE_SUPABASE_URL=...{'\n'}VITE_SUPABASE_PUBLISHABLE_KEY=...</pre>
      <p className="mt-3">You can browse <Link href="/" className="underline">available jobs</Link>.</p>
    </div>
  );
}

export function Login() {
  const { session, user } = useSession();
  const [role, setRole] = useState<'worker' | 'employer'>('worker');
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isResetFlow, setIsResetFlow] = useState(false);

  // Phone OTP state (deferred pre-production feature)
  const [showPhoneTab, setShowPhoneTab] = useState(false);
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location.search.includes('reset=true')) {
      setIsResetFlow(true);
    }
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, success: string, after?: () => void) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      if (r.ok) {
        setMsg({ ok: true, text: success });
        after?.();
      } else {
        setMsg({ ok: false, text: r.error ?? 'Something went wrong.' });
      }
    } catch {
      setMsg({ ok: false, text: 'Network error. Check your connection and try again.' });
    } finally {
      setBusy(false);
    }
  };

  const handleEmailAuth = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'signin') {
      run(() => signInWithEmail(email, password), 'Signed in successfully.');
    } else if (mode === 'signup') {
      run(
        () => signUpWithEmail(email, password, role, fullName),
        'Account created! Check your email for a confirmation link (if enabled), or sign in.'
      );
    } else if (mode === 'forgot') {
      run(() => resetPasswordForEmail(email), 'Password reset link sent! Check your inbox.');
    }
  };

  const handlePasswordUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    run(() => updateUserPassword(newPassword), 'Password updated successfully! You can now sign in.', () => {
      setIsResetFlow(false);
      setMode('signin');
    });
  };

  const phoneValid = normalizeIndianPhone(phone) !== null;

  return (
    <div className="min-h-[100dvh]">
      <PublicHeader />
      <div className="mx-auto grid max-w-5xl gap-8 px-4 py-10 md:grid-cols-[1fr_440px]">
        <div className="rise">
          <h1 className="text-4xl font-extrabold md:text-5xl">Sign in</h1>
          <p className="mt-3 max-w-md text-muted-foreground">
            Sign in with Email + Password, Google, or GitHub. Secure authentication powered by Supabase.
          </p>

          <div className="mt-6 space-y-3 max-w-md">
            <div className="flex items-start gap-2.5 rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary mt-0.5" />
              <span>
                <strong>Pre-Production Authentication:</strong> Roles are enforced on the backend via PostgreSQL RLS. Workers and Employers sign in with verified accounts.
              </span>
            </div>

            <div className="flex items-start gap-2.5 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground">
              <Info className="h-4 w-4 shrink-0 text-primary mt-0.5" />
              <span>
                <strong>Mobile Verification:</strong> Enter your mobile number to receive a verification code when enabled, or sign in with Google, GitHub, or email.
              </span>
            </div>
          </div>
        </div>

        <div className="rise rounded-2xl border bg-card p-6 shadow-sm" style={{ animationDelay: '80ms' }}>
          {session ? (
            <div className="space-y-4" data-testid="auth-signed-in-container">
              <div className="flex items-center gap-2 text-signal">
                <CheckCircle2 className="h-5 w-5" />
                <p className="font-semibold text-foreground" data-testid="text-signed-in">
                  You are signed in.
                </p>
              </div>
              <div className="rounded-lg bg-muted p-3 text-xs space-y-1">
                <p><span className="text-muted-foreground">Email:</span> <span className="font-mono">{user?.email ?? 'Unknown'}</span></p>
                <p><span className="text-muted-foreground">Role:</span> <span className="font-semibold capitalize">{String(user?.user_metadata?.role ?? 'Worker')}</span></p>
              </div>
              <div className="flex gap-2">
                <Link
                  href={user?.user_metadata?.role === 'employer' ? '/employer' : '/'}
                  className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  Go to Workspace
                </Link>
                <Button
                  variant="outline"
                  onClick={() => run(signOut, 'Signed out.')}
                  disabled={busy}
                  data-testid="button-signout"
                >
                  Sign out
                </Button>
              </div>
              {msg && <p className={msg.ok ? 'text-sm text-signal' : 'text-sm text-destructive'} role="status">{msg.text}</p>}
            </div>
          ) : !supabaseConfigured ? (
            <ConfigMissing />
          ) : isResetFlow ? (
            <form className="space-y-3" onSubmit={handlePasswordUpdate}>
              <h2 className="text-lg font-bold">Set new password</h2>
              <p className="text-xs text-muted-foreground">Enter a new secure password for your account.</p>
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                minLength={8}
                required
                data-testid="input-new-password"
              />
              <Button type="submit" className="w-full" disabled={busy || newPassword.length < 8}>
                {busy ? 'Updating...' : 'Update password'}
              </Button>
            </form>
          ) : (
            <div className="space-y-5">
              {/* Role Selector Tabs */}
              <Tabs value={role} onValueChange={(v) => { setRole(v as 'worker' | 'employer'); setMsg(null); }}>
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="worker" data-testid="tab-worker-login">Worker</TabsTrigger>
                  <TabsTrigger value="employer" data-testid="tab-employer-login">Employer</TabsTrigger>
                </TabsList>
              </Tabs>

              {/* OAuth Provider Buttons */}
              <div className="space-y-2">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-center gap-2 text-xs font-medium"
                  disabled={busy}
                  onClick={() => run(() => signInWithOAuth('google', role), 'Redirecting to Google...')}
                  data-testid="button-oauth-google"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                  </svg>
                  Continue with Google
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-center gap-2 text-xs font-medium"
                  disabled={busy}
                  onClick={() => run(() => signInWithOAuth('github', role), 'Redirecting to GitHub...')}
                  data-testid="button-oauth-github"
                >
                  <Github className="h-4 w-4" />
                  Continue with GitHub
                </Button>
              </div>

              <div className="relative my-3 text-center text-xs">
                <div className="absolute inset-0 flex items-center"><span className="w-full border-t" /></div>
                <span className="relative bg-card px-2 text-muted-foreground uppercase tracking-wider text-[10px]">Or continue with email</span>
              </div>

              {/* Email + Password Form */}
              <form className="space-y-3" onSubmit={handleEmailAuth}>
                {mode === 'signup' && (
                  <div className="space-y-1">
                    <Label htmlFor="fullName" className="text-xs">Full name</Label>
                    <Input
                      id="fullName"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={role === 'worker' ? 'e.g. Ramesh Kumar' : 'e.g. Anand Sharma'}
                      data-testid="input-fullname"
                    />
                  </div>
                )}

                <div className="space-y-1">
                  <Label htmlFor="email" className="text-xs">Email address</Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={role === 'employer' ? 'name@company.com' : 'you@example.com'}
                    required
                    data-testid="input-email"
                  />
                </div>

                {mode !== 'forgot' && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="password" className="text-xs">Password</Label>
                      {mode === 'signin' && (
                        <button
                          type="button"
                          className="text-[11px] text-primary hover:underline"
                          onClick={() => { setMode('forgot'); setMsg(null); }}
                          data-testid="link-forgot-password"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <Input
                      id="password"
                      type="password"
                      autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      minLength={mode === 'signup' ? 8 : 6}
                      required
                      data-testid="input-password"
                    />
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  disabled={busy || !email || (mode !== 'forgot' && !password)}
                  data-testid="button-submit-auth"
                >
                  <Mail className="mr-1.5 h-4 w-4" />
                  {busy
                    ? 'Processing...'
                    : mode === 'signin'
                    ? `Sign in as ${role === 'worker' ? 'Worker' : 'Employer'}`
                    : mode === 'signup'
                    ? `Create ${role === 'worker' ? 'Worker' : 'Employer'} Account`
                    : 'Send Reset Link'}
                </Button>

                <div className="flex items-center justify-between pt-1 text-xs text-muted-foreground">
                  {mode === 'signin' ? (
                    <>
                      <span>Don't have an account?</span>
                      <button
                        type="button"
                        className="font-medium text-primary underline"
                        onClick={() => { setMode('signup'); setMsg(null); }}
                        data-testid="button-switch-signup"
                      >
                        Create account
                      </button>
                    </>
                  ) : (
                    <>
                      <span>Already have an account?</span>
                      <button
                        type="button"
                        className="font-medium text-primary underline"
                        onClick={() => { setMode('signin'); setMsg(null); }}
                        data-testid="button-switch-signin"
                      >
                        Sign in
                      </button>
                    </>
                  )}
                </div>
              </form>

              {/* Deferred Phone OTP Accordion / Notice */}
              <div className="border-t pt-3">
                <button
                  type="button"
                  className="flex w-full items-center justify-between text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => setShowPhoneTab(!showPhoneTab)}
                  data-testid="toggle-phone-otp"
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    <Phone className="h-3.5 w-3.5" />
                    Mobile Phone OTP
                  </span>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono uppercase text-muted-foreground">
                    {showPhoneTab ? 'Hide' : 'Mobile OTP'}
                  </span>
                </button>

                {showPhoneTab && (
                  <div className="mt-3 rounded-lg border bg-muted/40 p-3 text-xs space-y-3">
                    <p className="text-muted-foreground">
                      Enter your mobile number to receive a verification code. Standard carrier and rate limits apply:
                    </p>
                    {!otpSent ? (
                      <form
                        className="space-y-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          run(
                            () => sendPhoneOtp(phone),
                            'SMS code requested via Supabase.',
                            () => { setOtpSent(true); setCooldown(45); }
                          );
                        }}
                      >
                        <Label htmlFor="phone" className="text-xs">Mobile number</Label>
                        <div className="flex">
                          <span className="flex items-center rounded-l-md border border-r-0 bg-muted px-2.5 font-mono text-xs">+91</span>
                          <Input
                            id="phone"
                            inputMode="tel"
                            autoComplete="tel-national"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="98xxxxxxxx"
                            className="h-8 rounded-l-none text-xs"
                            aria-invalid={phone.length > 0 && !phoneValid}
                            data-testid="input-phone"
                          />
                        </div>
                        {phone.length >= 10 && !phoneValid && (
                          <p className="text-[11px] text-destructive">Enter a 10-digit Indian mobile starting with 6 to 9.</p>
                        )}
                        <Button
                          type="submit"
                          size="sm"
                          variant="secondary"
                          className="w-full text-xs"
                          disabled={busy || !phoneValid}
                          data-testid="button-send-otp"
                        >
                          <Phone className="mr-1 h-3.5 w-3.5" />
                          {busy ? 'Sending...' : 'Send SMS code'}
                        </Button>
                      </form>
                    ) : (
                      <form
                        className="space-y-2"
                        onSubmit={(e) => {
                          e.preventDefault();
                          run(() => verifyPhoneOtp(phone, otp), 'Verified successfully.');
                        }}
                      >
                        <Label htmlFor="otp" className="text-xs">6-digit code sent to {normalizeIndianPhone(phone)}</Label>
                        <Input
                          id="otp"
                          inputMode="numeric"
                          maxLength={6}
                          value={otp}
                          onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                          className="h-8 font-mono tracking-widest text-xs"
                          data-testid="input-otp"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          className="w-full text-xs"
                          disabled={busy || otp.length !== 6}
                          data-testid="button-verify-otp"
                        >
                          {busy ? 'Checking...' : 'Verify SMS Code'}
                        </Button>
                        <div className="flex items-center justify-between text-[11px]">
                          <button
                            type="button"
                            className="underline text-muted-foreground"
                            onClick={() => { setOtpSent(false); setOtp(''); }}
                          >
                            Change number
                          </button>
                          <button
                            type="button"
                            disabled={busy || cooldown > 0}
                            className={cn('font-medium', cooldown > 0 ? 'text-muted-foreground cursor-not-allowed' : 'text-primary underline')}
                            onClick={() => run(() => sendPhoneOtp(phone), 'New SMS code requested.', () => setCooldown(45))}
                            data-testid="button-resend-otp"
                          >
                            {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend code'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {msg && !session && (
            <p
              className={cn(
                'mt-3 rounded p-2 text-xs font-medium',
                msg.ok ? 'bg-signal/10 text-signal' : 'bg-destructive/10 text-destructive'
              )}
              role="status"
              data-testid="text-auth-message"
            >
              {msg.text}
            </p>
          )}

          {liveRequested && !supabaseConfigured && (
            <p className="mt-3 text-[11px] text-muted-foreground">
              VITE_ENABLE_LIVE is true, but live mode remains blocked until VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are supplied.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

const LEGAL: Record<string, { title: string; body: [string, string][] }> = {
  terms: {
    title: 'Terms of use',
    body: [
      ['Verification & jobs', 'Employers must be verified before their job listings can be approved by trust & safety moderation.'],
      ['No fees for workers', 'Employers may not charge workers deposits, registration or training fees. Listings that do will be removed.'],
      ['Accounts', 'Workers and employers sign in with Google OAuth or verified email credentials. Administrative access is restricted by PostgreSQL allowlist.'],
      ['Payments', 'Commercial employer billing is currently disabled until authorized payment gateway integration is activated.'],
    ],
  },
  privacy: {
    title: 'Privacy notice',
    body: [
      ['What employers see', 'First name, city, area, experience and vehicle. Your phone number, email and ID documents remain masked by default.'],
      ['Discovery', 'Your profile is not searchable by employers unless you explicitly turn discovery on. It is off by default.'],
      ['Location', 'If you allow location, it is read on your device only and never stored continuously. Matching is by city and area.'],
      ['Account rights', 'See our full Privacy Policy and Support page for DPDP Act 2023 rights and current owner-pending legal entity details.'],
    ],
  },
};

export function Legal() {
  const { doc } = useParams<{ doc: string }>();
  const d = LEGAL[doc ?? ''] ?? LEGAL.terms;
  return (
    <div className="min-h-[100dvh]">
      <PublicHeader />
      <article className="mx-auto max-w-2xl px-4 py-10">
        <p className="inline-block rounded bg-plate px-2 py-1 font-mono text-xs font-bold uppercase text-accent-foreground" data-testid="status-legal-draft">Legal summary · See full policy before launch</p>
        <h1 className="mt-4 text-4xl font-extrabold">{d.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Formal legal entity registration, address, and grievance contact details remain pending owner completion before public launch.</p>
        <div className="mt-8 space-y-6">{d.body.map(([h, b]) => <section key={h}><h2 className="text-lg font-bold">{h}</h2><p className="mt-1 text-foreground/80">{b}</p></section>)}</div>
        <div className="mt-10 flex gap-4 text-sm"><Link href="/terms" className="underline">Full Terms</Link><Link href="/privacy" className="underline">Full Privacy Policy</Link></div>
      </article>
    </div>
  );
}

export function LiveSetup() {
  const { session } = useSession();
  return (
    <div className="flex min-h-[100dvh] items-center justify-center p-4">
      <div className="max-w-lg rounded-2xl border-2 border-foreground bg-card p-8" data-testid="screen-live-setup">
        <Wordmark />
        <h1 className="mt-6 text-3xl font-extrabold">Live portal not connected yet</h1>
        <p className="mt-3 text-muted-foreground">Live mode is enabled, but environment configuration is incomplete. To keep user data safe, live routes remain blocked until valid Supabase credentials are provided.</p>
        <ul className="mt-4 space-y-1 font-mono text-xs">
          <li>VITE_ENABLE_LIVE = true</li>
          <li>Live data wired = {gate.showLiveData ? 'yes' : 'no'}</li>
          <li>Session = {session ? 'signed in' : 'none'}</li>
        </ul>
        <div className="mt-6 flex gap-2">
          <Link href="/login" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Sign in</Link>
          <Link href="/privacy" className="rounded-md border px-4 py-2 text-sm">Privacy Policy</Link>
        </div>
      </div>
    </div>
  );
}

export function PreproductionRestricted({ onSignOut }: { onSignOut: () => Promise<void> | void }) {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center p-4 bg-muted/20">
      <div className="max-w-lg rounded-2xl border-2 border-foreground bg-card p-8 shadow-sm" data-testid="screen-preprod-restricted">
        <Wordmark />
        <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/10 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300">
          <Lock className="h-3.5 w-3.5" /> Controlled Pre-Production Preview
        </div>
        <h1 className="mt-4 text-2xl sm:text-3xl font-extrabold">Access restricted to approved testers</h1>
        <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
          FleetWala V2 is currently running in private pre-production verification mode. Only approved reviewer and administrator accounts can access delivery jobs, profiles, and hiring workflows right now.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button onClick={() => { void onSignOut(); }} data-testid="button-preprod-signout">
            Sign out
          </Button>
          <Link href="/support" className="inline-flex h-10 items-center rounded-md border px-4 text-sm font-medium hover:bg-muted">
            Contact support
          </Link>
          <Link href="/privacy" className="inline-flex h-10 items-center rounded-md border px-4 text-sm font-medium hover:bg-muted">
            Privacy policy
          </Link>
        </div>
      </div>
    </div>
  );
}
