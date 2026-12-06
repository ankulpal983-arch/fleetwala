import { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle, ArrowRight, CheckCircle2, LifeBuoy, Loader2, LogIn,
  LogOut, ShieldCheck, Smartphone,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LanguageSwitch, PilotChip, Wordmark } from '@/components/shell';
import { MobileOtpForm } from '@/components/mobile-otp-form';
import {
  type AuthCapabilities,
  fetchAuthCapabilities,
  getSupabase,
} from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import { resolveAccountIdentity } from '@/lib/identity';
import { sanitizeNextPath } from '@/lib/rules';
import { useI18n } from '@/lib/i18n';

function getSearchParam(name: string): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get(name);
}

export function VerifyMobilePage() {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const { ready, session, user, roleStatus, refreshRole, logout } = useAuth();
  const { lang, t } = useI18n();

  const [caps, setCaps] = useState<AuthCapabilities | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [doneRedirecting, setDoneRedirecting] = useState(false);

  const safeNext = sanitizeNextPath(getSearchParam('next'));
  const isChangeFlow = getSearchParam('change') === '1';

  useEffect(() => {
    let active = true;
    fetchAuthCapabilities().then((res) => {
      if (active) setCaps(res);
    });
    return () => {
      active = false;
    };
  }, []);

  const destinationAfterVerify = () => {
    if (safeNext) return safeNext;
    if (roleStatus.isAdmin) return '/admin';
    if (roleStatus.isEmployer || roleStatus.role === 'employer') {
      return roleStatus.onboarded ? '/employer' : '/onboarding/employer';
    }
    return roleStatus.onboarded ? '/' : '/onboarding/worker';
  };

  useEffect(() => {
    if (ready && session && roleStatus.phoneVerified && !isChangeFlow && !doneRedirecting) {
      setDoneRedirecting(true);
      navigate(destinationAfterVerify());
    }
  }, [ready, session, roleStatus.phoneVerified, roleStatus.role, roleStatus.onboarded, isChangeFlow, doneRedirecting, navigate]);

  const handleVerifiedSuccess = async () => {
    setErrorMsg(null);
    setDoneRedirecting(true);
    try {
      await getSupabase()?.auth.refreshSession().catch(() => undefined);
      await refreshRole();
      queryClient.invalidateQueries();
    } catch {
      // ignore refresh glitch; destination re-resolves state
    }
    navigate(destinationAfterVerify());
  };

  const handleSignInWithExistingMobile = async () => {
    await logout();
    navigate(safeNext ? `/login?next=${encodeURIComponent(safeNext)}` : '/login');
  };

  const identity = resolveAccountIdentity({ user, roleStatus, lang });
  const isConflict = Boolean(
    errorMsg && (errorMsg.toLowerCase().includes('already linked') || errorMsg.toLowerCase().includes('never merged'))
  );

  return (
    <div className="min-h-[100dvh] bg-background flex flex-col justify-between">
      <header className="border-b bg-background/95 backdrop-blur px-4 py-3">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2">
          <Wordmark />
          <div className="flex items-center gap-2 sm:gap-3">
            <PilotChip />
            <LanguageSwitch />
            {session ? (
              <Button variant="ghost" size="sm" onClick={() => void logout()} className="text-xs gap-1" data-testid="button-verify-logout">
                <LogOut className="h-3.5 w-3.5" /> {t('logOut')}
              </Button>
            ) : (
              <Link href="/login" className="text-xs font-semibold text-primary hover:underline">
                {t('signIn')}
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 py-8">
        <div className="w-full max-w-md mx-auto">
          <div className="rise rounded-2xl border bg-card p-6 md:p-8 shadow-md space-y-5">
            <div className="text-center space-y-2">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Smartphone className="h-6 w-6" />
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-foreground" data-testid="heading-verify-mobile">
                {isChangeFlow ? t('verifyMobileChangeHeading') : t('verifyMobileHeading')}
              </h1>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t('verifyMobileSubtitle')}
              </p>
            </div>

            {!ready ? (
              <div className="flex flex-col items-center gap-2 py-8 text-xs text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <span>Checking session...</span>
              </div>
            ) : !session ? (
              <div className="space-y-4 rounded-xl border bg-muted/30 p-4 text-center">
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {lang === 'hi'
                    ? 'मोबाइल नंबर वेरिफाई करने के लिए पहले साइन इन करें या नया खाता बनाएं।'
                    : 'Please sign in first to link and verify your +91 mobile number.'}
                </p>
                <div className="flex flex-col gap-2">
                  <Link
                    href={safeNext ? `/login?next=${encodeURIComponent(`/verify-mobile?next=${encodeURIComponent(safeNext)}`)}` : '/login?next=%2Fverify-mobile'}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                    data-testid="link-verify-signin"
                  >
                    <LogIn className="h-3.5 w-3.5" /> {t('signIn')}
                  </Link>
                  <Link href="/" className="text-xs font-medium text-muted-foreground hover:text-foreground">
                    Browse delivery jobs first
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <div className="rounded-xl border bg-muted/30 px-3.5 py-2.5 text-xs flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground truncate">{identity.displayName}</p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {identity.roleSubtitle}
                      {roleStatus.verifiedPhoneMasked ? ` · Current: ${roleStatus.verifiedPhoneMasked}` : ''}
                    </p>
                  </div>
                  {roleStatus.phoneVerified ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-signal/15 px-2.5 py-0.5 text-[11px] font-semibold text-signal">
                      <CheckCircle2 className="h-3 w-3" /> Verified
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                      Unverified
                    </span>
                  )}
                </div>

                {errorMsg && (
                  <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive space-y-2" role="alert" data-testid="alert-verify-mobile-error">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                    {isConflict && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={handleSignInWithExistingMobile}
                          className="h-8 bg-background text-xs text-foreground"
                          data-testid="button-conflict-switch-login"
                        >
                          Sign in with existing mobile
                        </Button>
                        <Link
                          href="/support"
                          className="inline-flex h-8 items-center gap-1 rounded-md border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted"
                        >
                          <LifeBuoy className="h-3 w-3" /> Account help
                        </Link>
                      </div>
                    )}
                  </div>
                )}

                {caps && !caps.phoneAuthEnabled ? (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-900">
                    {t('mobileOtpUnavailable')}
                  </div>
                ) : (
                  <MobileOtpForm
                    mode="link"
                    resendCooldownSeconds={caps?.resendCooldownSeconds ?? 30}
                    onError={setErrorMsg}
                    onSuccess={handleVerifiedSuccess}
                  />
                )}

                <div className="rounded-xl border border-signal/30 bg-signal/5 p-3 text-[11px] text-foreground flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-signal mt-0.5" />
                  <span>
                    {lang === 'hi'
                      ? 'आपका मोबाइल नंबर पब्लिक जॉब पेज पर नहीं दिखाया जाता।'
                      : 'Your verified mobile number stays protected and is never exposed on public job listings.'}
                  </span>
                </div>

                <div className="pt-1 flex items-center justify-between text-xs text-muted-foreground border-t">
                  <Link href="/" className="hover:text-foreground inline-flex items-center gap-1">
                    Browse jobs without applying <ArrowRight className="h-3 w-3" />
                  </Link>
                  <Link href="/support" className="hover:text-foreground">
                    {t('navHelp')}
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      <footer className="border-t py-4 text-center text-xs text-muted-foreground px-4">
        <span>FleetWala &copy; 2026. Data protection conforms to Digital Personal Data Protection Act 2023.</span>
      </footer>
    </div>
  );
}
