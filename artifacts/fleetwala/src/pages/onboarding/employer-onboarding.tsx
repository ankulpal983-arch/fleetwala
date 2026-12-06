import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import {
  AlertCircle, ArrowLeft, ArrowRight, Building2, Check, CheckCircle2,
  Loader2, ShieldAlert, ShieldCheck, Truck, UserRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LanguageSwitch, PilotChip, Wordmark } from '@/components/shell';
import { ALL_CITIES } from '@/lib/locations';
import { DELIVERY_CATEGORIES, EMPLOYER_BUSINESS_KINDS } from '@/lib/taxonomy';
import { getSupabase, liveMode, useSession } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import { getLiveEmployerOrg, registerLiveEmployer } from '@/lib/repo';
import { cn } from '@/lib/utils';

type EmployerType = 'company' | 'vendor_dsp' | 'recruitment_agency';
const TOTAL_STEPS = 5;
const STEP_LABELS = ['Recruiter', 'Business Details', 'Hiring Scope', 'Verification', 'Ready'];

export function EmployerOnboardingPage() {
  const [, navigate] = useLocation();
  const { session, user } = useSession();
  const { ready, roleStatus, refreshRole } = useAuth();

  useEffect(() => {
    if (liveMode && ready && session && !roleStatus.isAdmin && !roleStatus.employerOrg && !roleStatus.phoneVerified) {
      navigate(`/verify-mobile?next=${encodeURIComponent('/onboarding/employer')}`);
    }
  }, [ready, session, roleStatus.isAdmin, roleStatus.employerOrg, roleStatus.phoneVerified, navigate]);

  const [step, setStep] = useState(1);
  const [contactName, setContactName] = useState(user?.user_metadata?.full_name || '');
  const [contactRole, setContactRole] = useState('Operations / Hiring Manager');
  const [legalName, setLegalName] = useState('');
  const [businessKind, setBusinessKind] = useState('logistics_company');
  const [employerType, setEmployerType] = useState<EmployerType>('company');
  const [city, setCity] = useState('Delhi NCR');
  const [address, setAddress] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [website, setWebsite] = useState('');
  const [primaryCats, setPrimaryCats] = useState<string[]>(['ecommerce_delivery', 'quick_commerce']);
  const [hiringVolume, setHiringVolume] = useState('5–15 riders / month');
  const [pledgeAccepted, setPledgeAccepted] = useState(true);

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (user?.user_metadata?.full_name && !contactName) {
      setContactName(String(user.user_metadata.full_name));
    }
    if (session) {
      getLiveEmployerOrg().then((org) => {
        if (org) {
          navigate('/employer');
        }
      });
    }
  }, [session?.user?.id]);

  const toggleCat = (code: string) => {
    setPrimaryCats((prev) =>
      prev.includes(code) ? (prev.length > 1 ? prev.filter((x) => x !== code) : prev) : [...prev, code]
    );
  };

  const canAdvance = (): boolean => {
    if (step === 1) return contactName.trim().length >= 2;
    if (step === 2) return legalName.trim().length >= 2 && address.trim().length >= 4;
    if (step === 4) return pledgeAccepted;
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!pledgeAccepted) {
      setErrorMsg('Please confirm the Zero Registration Fee pledge before proceeding.');
      return;
    }

    setBusy(true);
    try {
      const res = await registerLiveEmployer(legalName.trim(), employerType);
      if (!res.ok) {
        setErrorMsg(res.error || 'Failed to register organization. Please try again.');
        setBusy(false);
        return;
      }
      if (contactName.trim().length >= 2) {
        await getSupabase()?.auth.updateUser({ data: { full_name: contactName.trim() } }).catch(() => undefined);
      }
      await refreshRole();
      navigate('/employer');
    } catch {
      setErrorMsg('Network error registering workspace. Please try again.');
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
          <LanguageSwitch />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 py-8">
        <div className="w-full max-w-2xl mx-auto">
          <div className="mb-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <Building2 className="h-3.5 w-3.5" />
                Step {step} of {TOTAL_STEPS} · {STEP_LABELS[step - 1]}
              </div>
              <span className="text-xs text-muted-foreground">Employer Workspace Onboarding</span>
            </div>
            <h1 className="mt-3 text-2xl md:text-3xl font-extrabold tracking-tight" data-testid="heading-employer-onboarding">
              Set up your employer workspace
            </h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Verify your delivery organization, configure your hiring scope, and publish jobs safely.
            </p>

            <div className="mt-4 grid grid-cols-5 gap-1.5">
              {STEP_LABELS.map((lbl, idx) => (
                <button
                  key={lbl}
                  type="button"
                  onClick={() => idx + 1 < step && setStep(idx + 1)}
                  title={lbl}
                  className={cn(
                    'h-2 rounded-full transition-colors',
                    idx + 1 <= step ? 'bg-primary' : 'bg-muted',
                    idx + 1 < step && 'cursor-pointer hover:bg-primary/80'
                  )}
                />
              ))}
            </div>
          </div>

          <div className="rise rounded-2xl border bg-card p-6 md:p-8 shadow-sm">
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
                  : handleSubmit
              }
              className="space-y-5"
            >
              {step === 1 && (
                <>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                      <UserRound className="h-4 w-4" /> Step 1: Recruiter Contact Details
                    </div>
                    {roleStatus.phoneVerified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-signal/10 px-2.5 py-0.5 text-[11px] font-semibold text-signal">
                        <ShieldCheck className="h-3 w-3" /> Recruiter mobile verified {roleStatus.verifiedPhoneMasked ?? ''}
                      </span>
                    )}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="employer-contact" className="text-xs font-medium">Hiring Manager / Contact Name</Label>
                      <Input
                        id="employer-contact"
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="e.g. Anand Sharma"
                        required
                        className="h-10 text-sm"
                        data-testid="input-org-contact-name"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="employer-role" className="text-xs font-medium">Role / Designation</Label>
                      <Input
                        id="employer-role"
                        value={contactRole}
                        onChange={(e) => setContactRole(e.target.value)}
                        placeholder="Operations Lead, Hub Manager, HR"
                        className="h-10 text-sm"
                      />
                    </div>
                  </div>
                  {user?.email && (
                    <div className="rounded-lg bg-muted/40 p-3 text-xs">
                      Account Email: <strong className="font-mono">{user.email}</strong>
                    </div>
                  )}
                </>
              )}

              {step === 2 && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="employer-legal-name" className="text-xs font-medium">Legal Organization / Brand Name</Label>
                    <Input
                      id="employer-legal-name"
                      value={legalName}
                      onChange={(e) => setLegalName(e.target.value)}
                      placeholder="e.g. QuickKart Logistics Pvt Ltd"
                      required
                      className="h-10 text-sm"
                      data-testid="input-org-name"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Business Category (10 Logistics Types)</Label>
                      <Select value={businessKind} onValueChange={setBusinessKind}>
                        <SelectTrigger className="h-10 text-sm"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {EMPLOYER_BUSINESS_KINDS.map((k) => (
                            <SelectItem key={k.code} value={k.code}>{k.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="employer-type" className="text-xs font-medium">Hiring Account Classification</Label>
                      <Select value={employerType} onValueChange={(v) => setEmployerType(v as EmployerType)}>
                        <SelectTrigger id="employer-type" className="h-10 text-sm" data-testid="select-org-type"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="company">Direct Enterprise / Brand / Cloud Kitchen</SelectItem>
                          <SelectItem value="vendor_dsp">Vendor / Delivery Service Partner (DSP)</SelectItem>
                          <SelectItem value="recruitment_agency">Logistics Recruitment Agency</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="employer-city" className="text-xs font-medium">Primary Hub City</Label>
                      <Select value={city} onValueChange={setCity}>
                        <SelectTrigger id="employer-city" className="h-10 text-sm" data-testid="select-org-city"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {ALL_CITIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="employer-gst" className="text-xs font-medium">GSTIN (Optional)</Label>
                      <Input
                        id="employer-gst"
                        value={gstNumber}
                        onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                        maxLength={15}
                        placeholder="15-char GSTIN if registered"
                        className="h-10 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="employer-address" className="text-xs font-medium">Primary Operating Hub / Office Address</Label>
                    <Input
                      id="employer-address"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="e.g. Plot 42, Dwarka Sector 12 Hub, Delhi NCR"
                      required
                      className="h-10 text-sm"
                      data-testid="input-org-address"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="employer-website" className="text-xs font-medium">Company Website (Optional)</Label>
                    <Input
                      id="employer-website"
                      type="url"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      placeholder="https://company.com"
                      className="h-10 text-sm"
                      data-testid="input-org-website"
                    />
                  </div>
                </>
              )}

              {step === 3 && (
                <>
                  <div className="space-y-2">
                    <Label className="text-xs font-medium flex items-center gap-1.5">
                      <Truck className="h-3.5 w-3.5 text-primary" /> Which delivery roles do you primarily hire for?
                    </Label>
                    <div className="grid grid-cols-2 gap-2">
                      {DELIVERY_CATEGORIES.map((c) => {
                        const active = primaryCats.includes(c.code);
                        return (
                          <button
                            key={c.code}
                            type="button"
                            onClick={() => toggleCat(c.code)}
                            className={cn(
                              'rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors',
                              active ? 'border-primary bg-primary/10 text-primary font-semibold' : 'bg-card hover:bg-muted'
                            )}
                          >
                            {c.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Estimated Monthly Hiring Requirement</Label>
                    <Select value={hiringVolume} onValueChange={setHiringVolume}>
                      <SelectTrigger className="h-10 text-sm"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="1–4 riders / month">1–4 staff / month</SelectItem>
                        <SelectItem value="5–15 riders / month">5–15 staff / month</SelectItem>
                        <SelectItem value="16–50 riders / month">16–50 staff / month</SelectItem>
                        <SelectItem value="50+ hub hiring">50+ multi-hub hiring</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 text-xs space-y-2">
                    <div className="flex items-center gap-1.5 font-bold text-foreground">
                      <ShieldAlert className="h-4 w-4 text-primary" />
                      Employer Verification &amp; Delivery-Only Compliance
                    </div>
                    <p className="text-muted-foreground leading-relaxed">
                      New organizations enter <strong>Pending Verification</strong>. You can create job drafts and organize templates right away; jobs publish live once your account passes verification and moderation checks.
                    </p>
                  </div>

                  <label className="flex items-start gap-2.5 rounded-xl border p-4 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pledgeAccepted}
                      onChange={(e) => setPledgeAccepted(e.target.checked)}
                      required
                      className="mt-0.5 h-4 w-4 rounded"
                    />
                    <span>
                      <strong>Zero-Fee &amp; Privacy Pledge:</strong> We will only post genuine delivery/logistics openings, will never charge workers any joining or training deposit, and will not ask workers for Aadhaar uploads or OTPs.
                    </span>
                  </label>
                </div>
              )}

              {step === 5 && (
                <div className="rounded-xl border bg-muted/30 p-4 text-xs space-y-2">
                  <p className="font-bold text-sm flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-signal" /> Ready to Launch Your Workspace
                  </p>
                  <dl className="grid grid-cols-2 gap-2 pt-1">
                    <div><dt className="text-muted-foreground">Organization</dt><dd className="font-semibold">{legalName}</dd></div>
                    <div><dt className="text-muted-foreground">Hub City</dt><dd className="font-semibold">{city}</dd></div>
                    <div><dt className="text-muted-foreground">Contact</dt><dd className="font-semibold">{contactName}</dd></div>
                    <div><dt className="text-muted-foreground">Initial State</dt><dd className="font-semibold text-amber-700">Pending Verification</dd></div>
                  </dl>
                  <p className="flex items-center gap-1.5 text-signal font-medium pt-1">
                    <ShieldCheck className="h-3.5 w-3.5" /> Protected by organization-scoped PostgreSQL RLS.
                  </p>
                </div>
              )}

              <div className="pt-2 flex items-center justify-between border-t">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={step === 1 || busy}
                  onClick={() => setStep((s) => Math.max(1, s - 1))}
                  className="text-xs"
                >
                  <ArrowLeft className="mr-1 h-3.5 w-3.5" /> Back
                </Button>

                {step < TOTAL_STEPS ? (
                  <Button type="submit" disabled={!canAdvance()} className="h-10 px-6 text-xs font-semibold">
                    Continue <ArrowRight className="ml-1.5 h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    disabled={busy}
                    className="h-10 px-6 text-xs font-semibold"
                    data-testid="button-complete-employer-onboarding"
                  >
                    {busy ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Creating Workspace...
                      </>
                    ) : (
                      <>
                        <Check className="mr-1.5 h-4 w-4" />
                        Complete Setup &amp; Open Workspace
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
        <span>FleetWala &copy; 2026. B2B Employer Portal.</span>
      </footer>
    </div>
  );
}
