import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import {
  ArrowRight, EyeOff, Lock, Mail, MapPin, Phone, ShieldCheck, Settings2, Gauge, Building2,
  Github, KeyRound, AlertCircle, CheckCircle2, Info, Search, Bike, Package, Clock,
  UserRound, ChevronDown, Check, Briefcase,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LanguageSwitch, PilotChip, Wordmark } from '@/components/shell';
import { Monogram } from '@/components/common';
import { JobCard } from '@/components/job-card';
import { DELIVERY_CATEGORIES, EMPLOYMENT_TYPES } from '@/lib/taxonomy';
import { ALL_CITIES } from '@/lib/locations';
import { getLiveJobs } from '@/lib/repo';
import { useI18n } from '@/lib/i18n';
import type { Job } from '@/lib/types';
import { cn } from '@/lib/utils';
import {
  gate, liveRequested, normalizeIndianPhone, sendEmailMagicLink, sendPhoneOtp, signOut,
  supabaseConfigured, useSession, verifyPhoneOtp, signInWithEmail, signUpWithEmail,
  signInWithOAuth, resetPasswordForEmail, updateUserPassword,
} from '@/lib/supabase';
import heroImg from '@/assets/hero-street.webp';

function PublicHeader() {
  const { lang } = useI18n();
  return (
    <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <Wordmark />
          <div className="hidden sm:block"><PilotChip /></div>
        </div>
        <nav className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm">
          <Link href="/" className="rounded-md px-2.5 py-1.5 font-medium text-foreground/80 hover:bg-muted" data-testid="link-find-jobs">
            {lang === 'hi' ? 'डिलीवरी नौकरियां' : 'Find delivery jobs'}
          </Link>
          <Link href="/signup?role=employer" className="hidden md:inline-flex rounded-md px-2.5 py-1.5 font-medium text-foreground/80 hover:bg-muted">
            {lang === 'hi' ? 'नियोक्ताओं के लिए' : 'For employers'}
          </Link>
          <Link href="/help" className="hidden sm:inline-flex rounded-md px-2.5 py-1.5 font-medium text-foreground/80 hover:bg-muted">
            {lang === 'hi' ? 'मदद' : 'Help'}
          </Link>
          <LanguageSwitch />
          <Link href="/login" className="rounded-md bg-primary px-3 py-1.5 font-semibold text-primary-foreground hover:bg-primary/90" data-testid="link-signin">
            {lang === 'hi' ? 'साइन इन' : 'Sign in'}
          </Link>
        </nav>
      </div>
    </header>
  );
}

const MAJOR_DELIVERY_CITIES = [
  'Delhi NCR', 'Mumbai', 'Bengaluru', 'Hyderabad', 'Pune', 'Chennai',
  'Kolkata', 'Ahmedabad', 'Jaipur', 'Lucknow', 'Surat', 'Chandigarh',
];

const LANDING_FAQS = [
  {
    q: 'Does FleetWala charge any registration fee or commission from workers?',
    a: 'Never. Applying, matching, interviewing, and getting hired on FleetWala is 100% free for workers. Any employer listing asking for upfront security deposits or registration fees is blocked and can be reported in one tap.',
  },
  {
    q: 'Is my phone number visible to all employers?',
    a: 'No. Your profile is hidden by default until you switch on discoverability, and your phone number is never shown in candidate previews. Communication happens inside FleetWala chat until you choose to proceed.',
  },
  {
    q: 'Do I need to upload Aadhaar or PAN documents?',
    a: 'No. FleetWala strictly forbids collecting Aadhaar numbers or personal ID card uploads from delivery workers. Employers only see your operational area, vehicle type, licence status (yes/no), and delivery experience.',
  },
  {
    q: 'What types of jobs are allowed on FleetWala?',
    a: 'FleetWala is built exclusively for delivery hiring across India: e-commerce, quick commerce, food delivery, grocery, pharmacy, hyperlocal courier, hub sorting, dark stores, warehousing, fleet vans, and B2B logistics.',
  },
  {
    q: 'How are employers verified before their jobs go live?',
    a: 'Employers register with their legal business name, hiring city, and contact details (with optional GSTIN). Verified employers receive a Verified badge after review, and job posts pass fee-claim and delivery-only checks.',
  },
];

export function Welcome() {
  const [, navigate] = useLocation();
  const { lang } = useI18n();
  const [city, setCity] = useState('');
  const [cat, setCat] = useState('');
  const [liveJobs, setLiveJobs] = useState<Job[]>([]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    let active = true;
    getLiveJobs()
      .then((jobs) => {
        if (active) setLiveJobs(jobs.slice(0, 6));
      })
      .catch(() => {
        if (active) setLiveJobs([]);
      });
    return () => { active = false; };
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const qs = new URLSearchParams();
    if (city.trim()) qs.set('city', city.trim());
    if (cat) qs.set('cat', cat);
    const suffix = qs.toString();
    navigate(suffix ? `/?${suffix}` : '/');
  };

  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <PublicHeader />

      {/* Hero Section */}
      <section className="mx-auto grid max-w-6xl gap-8 px-4 pb-12 pt-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:pt-12">
        <div className="rise">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-xs font-semibold text-primary">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{lang === 'hi' ? 'केवल डिलीवरी हायरिंग · भारत' : 'Delivery-Only Hiring Platform · India'}</span>
          </div>

          <h1 className="mt-4 font-display text-4xl font-extrabold leading-[1.06] tracking-tight sm:text-5xl lg:text-6xl">
            {lang === 'hi' ? (
              <>अपने शहर में वेरिफाइड <span className="text-primary">डिलीवरी जॉब्स</span> पाएं।</>
            ) : (
              <>Find verified <span className="text-primary">delivery jobs</span> near your area.</>
            )}
          </h1>

          <p className="mt-4 max-w-xl text-base text-muted-foreground sm:text-lg">
            Local work, built strictly for logistics &amp; last-mile delivery teams. Browse fixed-pay rider, dark-store, packer, and hub jobs with zero registration fees and protected contact details.
          </p>

          {/* Instant City & Delivery Category Search Bar */}
          <form onSubmit={handleSearch} className="mt-6 rounded-2xl border bg-card p-3 shadow-sm">
            <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  list="landing-cities"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder={lang === 'hi' ? 'शहर चुनें (जैसे Delhi NCR)' : 'City (e.g. Delhi NCR, Mumbai)'}
                  className="h-11 pl-9 text-sm"
                  aria-label="Search by city"
                />
                <datalist id="landing-cities">
                  {ALL_CITIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <select
                value={cat}
                onChange={(e) => setCat(e.target.value)}
                aria-label="Delivery category"
                className="h-11 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="">{lang === 'hi' ? 'सभी डिलीवरी भूमिकाएं' : 'All delivery categories'}</option>
                {DELIVERY_CATEGORIES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {lang === 'hi' ? item.labelHi : item.label}
                  </option>
                ))}
              </select>
              <Button type="submit" className="h-11 px-5 font-semibold" data-testid="button-landing-search">
                <Search className="mr-1.5 h-4 w-4" />
                {lang === 'hi' ? 'खोजें' : 'Find jobs'}
              </Button>
            </div>
          </form>

          {/* Dual Role Entry CTAs */}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Link
              href="/signup?role=worker"
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs hover:bg-primary/90"
              data-testid="link-hero-find"
            >
              <UserRound className="h-4 w-4" />
              {lang === 'hi' ? 'मुझे डिलीवरी जॉब चाहिए' : 'I want a delivery job'}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/signup?role=employer"
              className="inline-flex h-11 items-center gap-2 rounded-lg border bg-card px-5 text-sm font-semibold text-foreground hover:bg-muted"
              data-testid="link-hero-employer"
            >
              <Building2 className="h-4 w-4 text-primary" />
              {lang === 'hi' ? 'मुझे डिलीवरी स्टाफ रखना है' : 'I want to hire delivery workers'}
            </Link>
          </div>
        </div>

        {/* Hero Visual */}
        <div className="rise relative" style={{ animationDelay: '80ms' }}>
          <img
            src={heroImg}
            alt="Delivery rider and warehouse associate in an Indian logistics hub"
            className="aspect-[4/3] w-full rounded-2xl border bg-card object-cover shadow-md"
          />
          <div className="mt-3 grid grid-cols-3 gap-2">
            {[
              { icon: ShieldCheck, title: 'Zero Fees', sub: 'Free for workers' },
              { icon: EyeOff, title: 'Phone Safe', sub: 'Never public' },
              { icon: MapPin, title: '15 km Match', sub: 'Area-first jobs' },
            ].map((item) => (
              <div key={item.title} className="rounded-xl border bg-card p-3 shadow-xs">
                <item.icon className="h-4 w-4 text-primary" />
                <p className="mt-1.5 text-xs font-bold">{item.title}</p>
                <p className="text-[11px] text-muted-foreground">{item.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Live Approved Jobs Preview (Only Real DB Jobs) */}
      <section className="border-y bg-card/60 py-12">
        <div className="mx-auto max-w-6xl px-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-primary">Live verified openings</p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight">Recent approved delivery jobs</h2>
            </div>
            <Link href="/" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
              Browse all openings <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {liveJobs.length > 0 ? (
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {liveJobs.map((job, idx) => (
                <JobCard key={job.id} job={job} saved={false} onToggleSave={() => navigate(`/jobs/${job.id}`)} index={idx} />
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-xl border bg-card p-6 text-center">
              <p className="text-sm font-semibold">Verified delivery jobs update live in your city feed.</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Open the live job directory to filter by city, locality, vehicle requirement, and guaranteed monthly pay.
              </p>
              <Link
                href="/"
                className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground"
              >
                Open Delivery Job Feed <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* 14 Controlled Delivery Categories */}
      <section className="mx-auto max-w-6xl px-4 py-12">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">Delivery-only taxonomy</p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight">Explore 14 specialized delivery roles</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Every listing on FleetWala belongs to verified logistics, fulfilment, or last-mile delivery operations.
          </p>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {DELIVERY_CATEGORIES.map((category) => (
            <Link
              key={category.code}
              href={`/?cat=${encodeURIComponent(category.code)}`}
              className="flex items-center gap-2.5 rounded-xl border bg-card p-3 text-sm font-medium transition-colors hover:border-primary/40 hover:bg-primary/5"
            >
              <Package className="h-4 w-4 shrink-0 text-primary" />
              <span className="truncate">{lang === 'hi' ? category.labelHi : category.label}</span>
            </Link>
          ))}
        </div>

        {/* Employment Types + Top Cities */}
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border bg-card p-5">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <Clock className="h-4 w-4 text-primary" /> Shift &amp; Employment Types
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
              <MapPin className="h-4 w-4 text-primary" /> Browse by Delivery Hub City
            </h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {MAJOR_DELIVERY_CITIES.map((hubCity) => (
                <Link
                  key={hubCity}
                  href={`/?city=${encodeURIComponent(hubCity)}`}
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
      <section className="border-y bg-card/60 py-12">
        <div className="mx-auto max-w-6xl px-4">
          <h2 className="text-center text-2xl font-bold tracking-tight">How FleetWala works</h2>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border bg-card p-6">
              <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <Bike className="h-3.5 w-3.5" /> For Delivery Workers
              </div>
              <ol className="mt-4 space-y-3 text-sm">
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">1</span>
                  <span>Create a free profile with your city, area, vehicle type, and delivery preference — no Aadhaar needed.</span>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">2</span>
                  <span>Filter jobs by fixed monthly vs per-order pay, company EV/bike availability, and shift timings.</span>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">3</span>
                  <span>Apply in one tap, track your 7-stage status, confirm interviews, and chat directly with recruiters.</span>
                </li>
              </ol>
            </div>

            <div className="rounded-2xl border bg-card p-6">
              <div className="inline-flex items-center gap-2 rounded-full bg-signal/15 px-3 py-1 text-xs font-semibold text-signal">
                <Briefcase className="h-3.5 w-3.5" /> For Logistics Employers
              </div>
              <ol className="mt-4 space-y-3 text-sm">
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-signal text-xs font-bold text-white">1</span>
                  <span>Register your fleet, DSP, warehouse, dark store, or courier hub and complete employer verification.</span>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-signal text-xs font-bold text-white">2</span>
                  <span>Publish clear delivery jobs specifying fixed pay, per-order rates, DL requirements, and hub locality.</span>
                </li>
                <li className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-signal text-xs font-bold text-white">3</span>
                  <span>Review rule-matched applicants, save notes, schedule interviews, and move hires through your pipeline.</span>
                </li>
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* Trust & Safety */}
      <section className="mx-auto max-w-6xl px-4 py-12">
        <div className="grid gap-4 rounded-2xl border bg-sidebar p-6 text-sidebar-foreground md:grid-cols-3 md:p-8">
          <div className="flex items-start gap-3">
            <ShieldCheck className="h-5 w-5 shrink-0 text-accent" />
            <div>
              <h3 className="text-sm font-bold">Verified Employers &amp; Anti-Fee Guard</h3>
              <p className="mt-1 text-xs text-sidebar-foreground/75">
                Suspicious deposit claims are auto-flagged for moderation and reviewed under DPDP-aligned trust rules.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Lock className="h-5 w-5 shrink-0 text-accent" />
            <div>
              <h3 className="text-sm font-bold">Strict Privacy &amp; Consent</h3>
              <p className="mt-1 text-xs text-sidebar-foreground/75">
                Discoverability stays OFF by default. Candidates appear with anonymised IDs until they apply.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Check className="h-5 w-5 shrink-0 text-accent" />
            <div>
              <h3 className="text-sm font-bold">Guaranteed vs Variable Pay Clarity</h3>
              <p className="mt-1 text-xs text-sidebar-foreground/75">
                Every listing separates fixed monthly/daily salary from per-order variable payout and fuel support.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Accordion */}
      <section className="mx-auto max-w-3xl px-4 pb-14">
        <h2 className="text-center text-2xl font-bold tracking-tight">Frequently asked questions</h2>
        <div className="mt-6 space-y-2.5">
          {LANDING_FAQS.map((item, idx) => {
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
          <span>FleetWala — India&apos;s delivery-only hiring marketplace. Verified employers and privacy-protected hiring.</span>
          <div className="flex flex-wrap gap-4">
            <Link href="/" className="hover:underline">Find jobs</Link>
            <Link href="/help" className="hover:underline">Help Center</Link>
            <Link href="/support" className="hover:underline">Grievance &amp; Support</Link>
            <Link href="/terms" className="hover:underline">Terms</Link>
            <Link href="/privacy" className="hover:underline">Privacy</Link>
          </div>
        </div>
      </footer>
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
                <strong>Phone OTP Notice:</strong> SMS OTP (MSG91) is deferred for pre-production to remove external gateway blockers. Phone numbers remain optional profile fields.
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
                    Mobile Phone OTP (MSG91)
                  </span>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono uppercase text-muted-foreground">
                    {showPhoneTab ? 'Hide' : 'Deferred (Coming Soon)'}
                  </span>
                </button>

                {showPhoneTab && (
                  <div className="mt-3 rounded-lg border bg-muted/40 p-3 text-xs space-y-3">
                    <p className="text-muted-foreground">
                      Mobile OTP with MSG91 DLT gateway is deferred for pre-production to avoid third-party SMS failures. You can test the input validation below:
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
