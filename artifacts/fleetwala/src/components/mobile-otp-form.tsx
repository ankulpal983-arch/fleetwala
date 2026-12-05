import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Loader2, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { InputOTP, InputOTPGroup, InputOTPSlot } from '@/components/ui/input-otp';
import {
  INDIAN_MOBILE,
  requestPhoneLinkOtp,
  sendPhoneOtp,
  supabaseConfigured,
  verifyPhoneLinkOtp,
  verifyPhoneOtp,
} from '@/lib/supabase';
import { useI18n } from '@/lib/i18n';

export interface MobileOtpFormProps {
  mode: 'signin' | 'signup' | 'link';
  role?: 'worker' | 'employer';
  resendCooldownSeconds?: number;
  disabled?: boolean;
  onSuccess: () => void | Promise<void>;
  onError?: (msg: string | null) => void;
}

export function MobileOtpForm({
  mode,
  role,
  resendCooldownSeconds = 30,
  disabled = false,
  onSuccess,
  onError,
}: MobileOtpFormProps) {
  const { t } = useI18n();
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const autoSubmittedRef = useRef<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const cleanDigits = phoneDigits.replace(/\D/g, '').slice(0, 10);
  const isPhoneValid = INDIAN_MOBILE.test(cleanDigits);

  const handleRequestOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    onError?.(null);
    if (!isPhoneValid) {
      onError?.('Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.');
      return;
    }

    setBusy(true);
    try {
      const res =
        mode === 'link'
          ? await requestPhoneLinkOtp(cleanDigits)
          : await sendPhoneOtp(cleanDigits, mode === 'signup' ? role : undefined);
      if (!res.ok) {
        onError?.(res.error);
        return;
      }
      setStep('otp');
      setOtp('');
      autoSubmittedRef.current = null;
      setCooldown(resendCooldownSeconds);
    } catch {
      onError?.('Network error while requesting OTP. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async (codeOverride?: string) => {
    const code = (codeOverride ?? otp).replace(/\D/g, '');
    if (code.length !== 6 || busy) return;
    onError?.(null);
    setBusy(true);
    try {
      const res =
        mode === 'link'
          ? await verifyPhoneLinkOtp(cleanDigits, code)
          : await verifyPhoneOtp(cleanDigits, code);
      if (!res.ok) {
        onError?.(res.error);
        return;
      }
      await onSuccess();
    } catch {
      onError?.('Network error while verifying OTP. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (step !== 'otp') return;
    const clean = otp.replace(/\D/g, '');
    if (clean.length === 6 && !busy && autoSubmittedRef.current !== clean) {
      autoSubmittedRef.current = clean;
      void handleVerifyOtp(clean);
    }
  }, [otp, step, busy]);

  if (step === 'phone') {
    return (
      <form onSubmit={handleRequestOtp} className="space-y-3" data-testid="form-mobile-otp-request">
        <div className="space-y-1.5">
          <Label htmlFor={`mobile-input-${mode}`} className="text-xs font-medium">
            {t('mobileNumberLabel')}
          </Label>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-10 shrink-0 items-center rounded-md border bg-muted/60 px-3 text-sm font-semibold text-foreground">
              +91
            </span>
            <Input
              id={`mobile-input-${mode}`}
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={10}
              value={cleanDigits}
              onChange={(e) => {
                onError?.(null);
                setPhoneDigits(e.target.value.replace(/\D/g, '').slice(0, 10));
              }}
              placeholder={t('mobilePlaceholder')}
              disabled={busy || disabled || !supabaseConfigured}
              className="h-10 text-sm tracking-wide"
              data-testid="input-mobile-number"
            />
          </div>
        </div>

        <Button
          type="submit"
          className="w-full h-10 font-semibold text-sm gap-2"
          disabled={busy || disabled || !isPhoneValid || !supabaseConfigured}
          data-testid="button-get-otp"
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {t('sendingOtp')}
            </>
          ) : (
            <>
              <Smartphone className="h-4 w-4" />
              {t('getOtp')}
            </>
          )}
        </Button>
      </form>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void handleVerifyOtp();
      }}
      className="space-y-4"
      data-testid="form-mobile-otp-verify"
    >
      <div className="rounded-lg border bg-muted/40 p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-foreground">{t('enterOtpTitle')}</span>
          <button
            type="button"
            onClick={() => {
              onError?.(null);
              setStep('phone');
              setOtp('');
            }}
            disabled={busy}
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            data-testid="button-change-mobile"
          >
            <ArrowLeft className="h-3 w-3" />
            {t('changeNumber')}
          </button>
        </div>
        <p className="mt-1 text-muted-foreground">
          {t('otpSentTo')} <span className="font-semibold text-foreground">+91 {cleanDigits}</span>
        </p>
      </div>

      <div className="flex justify-center">
        <InputOTP
          maxLength={6}
          value={otp}
          onChange={(val) => {
            onError?.(null);
            setOtp(val.replace(/\D/g, '').slice(0, 6));
          }}
          autoFocus
          autoComplete="one-time-code"
          inputMode="numeric"
          disabled={busy}
          data-testid="input-otp-code"
        >
          <InputOTPGroup>
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <InputOTPSlot
                key={index}
                index={index}
                className="h-11 w-10 text-base font-semibold"
              />
            ))}
          </InputOTPGroup>
        </InputOTP>
      </div>

      <Button
        type="submit"
        className="w-full h-10 font-semibold text-sm"
        disabled={busy || otp.length !== 6}
        data-testid="button-verify-otp"
      >
        {busy ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin mr-2" />
            {t('verifyingOtp')}
          </>
        ) : (
          t('verifyAndContinue')
        )}
      </Button>

      <div className="flex items-center justify-center text-xs text-muted-foreground">
        {cooldown > 0 ? (
          <span data-testid="text-otp-cooldown">
            {t('resendOtpIn')} <span className="font-semibold text-foreground tabular-nums">{cooldown}s</span>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => void handleRequestOtp()}
            disabled={busy}
            className="font-semibold text-primary hover:underline"
            data-testid="button-resend-otp"
          >
            {t('resendOtpNow')}
          </button>
        )}
      </div>
    </form>
  );
}
