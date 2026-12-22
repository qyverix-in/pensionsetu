import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { ShieldCheck, Mail, Smartphone, ArrowLeft, Lock, PhoneOff, Building2 } from 'lucide-react';
import { PublicLayout } from '@/components/PublicLayout';
import { Button, Card, Input, Label, FieldError } from '@/components/ui/primitives';
import { useAuth } from '@/contexts/AuthContext';
import { api, ApiError, setSessionToken } from '@/lib/api';
import { usePublicConfig } from '@/hooks/usePublicConfig';
import type { User, AppLang } from '@/types';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

/** Only same-site paths may be used as a post-login destination (no open redirects). */
function safeNext(next: string | null): string | null {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return null;
  return next;
}

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { login, setUser } = useAuth();
  const [mode, setMode] = useState<'password' | 'otp'>('password');
  // The sign-in code option appears only when this deployment really sends SMS.
  const smsSignIn = usePublicConfig().data?.sms_sign_in === true;
  const [error, setError] = useState<string | null>(null);

  // OTP state
  const [mobile, setMobile] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);

  const form = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const [loginParams] = useSearchParams();
  const redirectForRole = (u: User) => {
    if (u.role === 'admin') navigate('/admin');
    else if (u.role === 'officer') navigate('/officer');
    else navigate(safeNext(loginParams.get('next')) ?? '/dashboard');
  };

  const onSubmitPassword = async (vals: z.infer<typeof loginSchema>) => {
    setError(null);
    try {
      const u = await login(vals.email, vals.password);
      redirectForRole(u);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed');
    }
  };

  const onRequestOtp = async () => {
    setError(null);
    setOtpBusy(true);
    try {
      await api.post<{ message: string }>('/auth/otp/request', {
        mobile,
        purpose: 'login',
      });
      setOtpSent(true);
    } catch (err) {
      const code = err instanceof ApiError ? (err.data as { code?: string } | undefined)?.code : undefined;
      setError(
        code === 'sms_unavailable'
          ? t('auth.smsUnavailable')
          : err instanceof ApiError && err.status === 429
            ? t('auth.codeWait')
            : t('auth.sendFailed'),
      );
    } finally {
      setOtpBusy(false);
    }
  };

  const onVerifyOtp = async () => {
    setError(null);
    setOtpBusy(true);
    try {
      const res = await api.post<{ user: User; token?: string }>('/auth/otp/verify', {
        mobile,
        code: otpCode,
        purpose: 'login',
      });
      if (res.token) setSessionToken(res.token);
      setUser(res.user);
      redirectForRole(res.user);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? t('auth.codeWait') : t('auth.codeFailed'));
    } finally {
      setOtpBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-16 grid lg:grid-cols-12 gap-8 items-start">
        <Card className="lg:col-span-7 p-6 sm:p-10 space-y-6">
          <div>
            <h1 className="display dot-end text-[2.4rem] sm:text-[3.2rem] text-ink dark:text-paper">
              {t('auth.loginTitle')}
            </h1>
            <p className="mt-4 text-base text-muted-foreground">{t('auth.loginSubtitle')}</p>
          </div>

          {smsSignIn && (
          <div className="grid grid-cols-2 rounded-[6px] border border-ink/15 bg-paper-2/70 p-1 dark:border-paper/15 dark:bg-[#121110]">
            <button
              type="button"
              aria-pressed={mode === 'password'}
              onClick={() => { setMode('password'); setError(null); }}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[4px] py-2 text-sm font-medium transition-colors ${mode === 'password' ? 'bg-ink text-paper dark:bg-paper dark:text-ink' : 'text-mute hover:text-ink dark:text-paper/70'}`}
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              {t('auth.passwordTab')}
            </button>
            <button
              type="button"
              aria-pressed={mode === 'otp'}
              onClick={() => { setMode('otp'); setError(null); }}
              className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[4px] py-2 text-sm font-medium transition-colors ${mode === 'otp' ? 'bg-ink text-paper dark:bg-paper dark:text-ink' : 'text-mute hover:text-ink dark:text-paper/70'}`}
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              {t('auth.otpTab')}
            </button>
          </div>
          )}

          {error && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800 dark:bg-rose-950/50 dark:border-rose-800 dark:text-rose-200">
              {error}
            </div>
          )}

          {mode === 'password' ? (
            <form onSubmit={form.handleSubmit(onSubmitPassword)} className="space-y-4">
              <div>
                <Label htmlFor="login-email">{t('auth.email')}</Label>
                <Input id="login-email" type="email" autoComplete="email" {...form.register('email')} />
                <FieldError htmlFor="login-email" message={form.formState.errors.email?.message} />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label htmlFor="login-password" className="mb-0">{t('auth.password')}</Label>
                  <Link to="/forgot-password" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm dark:text-paper">
                    {t('auth.forgotLink')}
                  </Link>
                </div>
                <Input id="login-password" type="password" autoComplete="current-password" {...form.register('password')} />
                <FieldError htmlFor="login-password" message={form.formState.errors.password?.message} />
              </div>
              <Button type="submit" size="lg" className="w-full" disabled={form.formState.isSubmitting}>
                {form.formState.isSubmitting ? t('app.loading') : t('nav.login')}
              </Button>
            </form>
          ) : (
            <div className="space-y-4">
              <div>
                <Label htmlFor="otp-mobile">{t('auth.mobile')}</Label>
                <Input
                  id="otp-mobile"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  maxLength={10}
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))}
                />
              </div>
              {!otpSent ? (
                <Button type="button" size="lg" className="w-full" onClick={onRequestOtp} disabled={otpBusy || mobile.length < 10}>
                  {otpBusy ? t('app.loading') : t('auth.sendOtp')}
                </Button>
              ) : (
                <>
                  <div role="status" className="rounded-xl border border-mint bg-teal-soft p-3 text-xs font-semibold text-teal-deep dark:bg-teal-deep/60 dark:text-mint">
                    {t('auth.otpSentHint')}
                  </div>
                  <div>
                    <Label htmlFor="otp-code">{t('auth.otpCode')}</Label>
                    <Input
                      id="otp-code"
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button type="button" variant="outline" onClick={() => { setOtpSent(false); setOtpCode(''); }}>
                      {t('app.back')}
                    </Button>
                    <Button type="button" className="flex-1" onClick={onVerifyOtp} disabled={otpBusy || otpCode.length !== 6}>
                      {t('auth.verifyOtp')}
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}

          <p className="text-sm text-center text-muted-foreground pt-2">
            {t('auth.noAccount')}{' '}
            <Link to="/register" className="font-bold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm dark:text-paper">
              {t('nav.register')}
            </Link>
          </p>
        </Card>

        <Card className="lg:col-span-5 p-6 space-y-4 border-transparent bg-doc-passbook/55 text-[#1F3560] dark:border-paper/10 dark:bg-[#1B1A18] dark:text-paper/80 lg:mt-24">
          <h2 className="text-base font-extrabold text-teal-deep dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-teal-primary dark:text-mint" aria-hidden="true" />
            {t('auth.secureTitle')}
          </h2>
          <ul className="space-y-3 text-xs text-muted-foreground leading-relaxed">
            <li className="flex gap-2.5">
              <PhoneOff className="h-4 w-4 shrink-0 text-teal-primary dark:text-mint" aria-hidden="true" />
              <span>{t('auth.secureTipOtp')}</span>
            </li>
            <li className="flex gap-2.5">
              <Lock className="h-4 w-4 shrink-0 text-teal-primary dark:text-mint" aria-hidden="true" />
              <span>{t('auth.secureTipDevice')}</span>
            </li>
            <li className="flex gap-2.5">
              <Building2 className="h-4 w-4 shrink-0 text-teal-primary dark:text-mint" aria-hidden="true" />
              <span>{t('auth.secureTipStaff')}</span>
            </li>
          </ul>
        </Card>
      </div>
    </PublicLayout>
  );
}

const registerSchema = z
  .object({
    name: z.string().min(2, 'Enter your full name'),
    email: z.string().email('Enter a valid email address'),
    mobile: z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
    password: z.string().min(8, 'Use at least 8 characters'),
    password_confirmation: z.string(),
  })
  .refine((d) => d.password === d.password_confirmation, {
    message: 'Passwords do not match',
    path: ['password_confirmation'],
  });

export function RegisterPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { register } = useAuth();
  const [registerParams] = useSearchParams();
  const [error, setError] = useState<string | null>(null);

  const form = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', mobile: '', password: '', password_confirmation: '' },
  });

  const onSubmit = async (vals: z.infer<typeof registerSchema>) => {
    setError(null);
    try {
      const lang = (i18n.language?.slice(0, 2) || 'en') as AppLang;
      await register({ ...vals, preferred_language: lang });
      navigate(safeNext(registerParams.get('next')) ?? '/start');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed');
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-lg mx-auto px-4 py-12">
        <Card className="p-6 sm:p-8 space-y-5">
          <div>
            <h1 className="display dot-end text-[2.2rem] sm:text-[2.8rem] text-ink dark:text-paper">{t('auth.registerTitle')}</h1>
            <p className="text-sm text-muted-foreground mt-1">{t('auth.registerSubtitle')}</p>
          </div>
          {error && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              {error}
            </div>
          )}
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <Label htmlFor="reg-name">{t('auth.fullName')}</Label>
              <Input id="reg-name" {...form.register('name')} />
              <FieldError htmlFor="reg-name" message={form.formState.errors.name?.message} />
            </div>
            <div>
              <Label htmlFor="reg-email">{t('auth.email')}</Label>
              <Input id="reg-email" type="email" {...form.register('email')} />
              <FieldError htmlFor="reg-email" message={form.formState.errors.email?.message} />
            </div>
            <div>
              <Label htmlFor="reg-mobile">{t('auth.mobile')}</Label>
              <Input id="reg-mobile" type="tel" placeholder="9800000010" {...form.register('mobile')} />
              <FieldError htmlFor="reg-mobile" message={form.formState.errors.mobile?.message} />
            </div>
            <div>
              <Label htmlFor="reg-pass">{t('auth.password')}</Label>
              <Input id="reg-pass" type="password" {...form.register('password')} />
              <FieldError htmlFor="reg-pass" message={form.formState.errors.password?.message} />
            </div>
            <div>
              <Label htmlFor="reg-pass2">{t('auth.confirmPassword')}</Label>
              <Input id="reg-pass2" type="password" {...form.register('password_confirmation')} />
              <FieldError htmlFor="reg-pass2" message={form.formState.errors.password_confirmation?.message} />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? t('app.loading') : t('nav.register')}
            </Button>
          </form>
          <p className="text-sm text-center text-muted-foreground">
            {t('auth.hasAccount')}{' '}
            <Link to="/login" className="font-bold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm dark:text-paper">
              {t('nav.login')}
            </Link>
          </p>
        </Card>
      </div>
    </PublicLayout>
  );
}

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      const res = await api.post<{ message: string }>('/auth/forgot-password', { email });
      setStatus(res.message);
    } catch (err) {
      setStatus(err instanceof ApiError ? err.message : 'Unable to process request');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-14">
        <Card className="p-6 sm:p-8 space-y-5">
          <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm dark:text-paper">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {t('nav.login')}
          </Link>
          <div>
            <h1 className="display dot-end text-[2.2rem] sm:text-[2.8rem] text-ink dark:text-paper">{t('auth.forgotTitle')}</h1>
            <p className="text-sm text-muted-foreground mt-1">{t('auth.forgotSubtitle')}</p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="fp-email">{t('auth.email')}</Label>
              <Input id="fp-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? t('app.loading') : t('auth.sendResetLink')}
            </Button>
          </form>
          {status && (
            <div role="status" className="rounded-xl border border-mint bg-teal-soft p-3 text-xs font-semibold text-teal-deep">
              {status}
            </div>
          )}
        </Card>
      </div>
    </PublicLayout>
  );
}

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const email = params.get('email') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const linkValid = token.length > 0 && email.length > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setError(t('auth.passwordRules'));
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.post<{ message: string }>('/auth/reset-password', {
        token,
        email,
        password,
        password_confirmation: confirm,
      });
      setDone(res.message);
      setTimeout(() => navigate('/login', { replace: true }), 2500);
    } catch (err) {
      setError(err instanceof ApiError ? firstValidationMessage(err) : 'Unable to reset password.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-md mx-auto px-4 py-14">
        <Card className="p-6 sm:p-8 space-y-5">
          <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink underline decoration-verm/50 decoration-[1.5px] underline-offset-4 hover:decoration-verm dark:text-paper">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {t('nav.login')}
          </Link>
          <div>
            <h1 className="display dot-end text-[2.2rem] sm:text-[2.8rem] text-ink dark:text-paper">{t('auth.resetTitle')}</h1>
            <p className="text-sm text-muted-foreground mt-1">{t('auth.resetSubtitle')}</p>
          </div>
          {!linkValid ? (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              {t('auth.resetInvalidLink')}{' '}
              <Link to="/forgot-password" className="underline">{t('auth.forgotTitle')}</Link>
            </div>
          ) : done ? (
            <div role="status" className="rounded-xl border border-mint bg-teal-soft p-3 text-xs font-semibold text-teal-deep">
              {done}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <Label htmlFor="rp-email">{t('auth.email')}</Label>
                <Input id="rp-email" type="email" value={email} readOnly aria-readonly="true" />
              </div>
              <div>
                <Label htmlFor="rp-password">{t('auth.newPassword')}</Label>
                <Input id="rp-password" type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby="rp-rules" />
                <p id="rp-rules" className="mt-1 text-[11px] text-muted-foreground">{t('auth.passwordRules')}</p>
              </div>
              <div>
                <Label htmlFor="rp-confirm">{t('auth.confirmPassword')}</Label>
                <Input id="rp-confirm" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              </div>
              <FieldError htmlFor="rp-confirm" message={error} />
              <Button type="submit" size="lg" className="w-full" disabled={busy}>
                {busy ? t('app.loading') : t('auth.resetSubmit')}
              </Button>
            </form>
          )}
        </Card>
      </div>
    </PublicLayout>
  );
}

/** Prefer the first Laravel field error over the generic "The given data was invalid." */
export function firstValidationMessage(err: ApiError): string {
  const data = err.data as { errors?: Record<string, string[]> } | null;
  const first = data?.errors ? Object.values(data.errors)[0]?.[0] : undefined;
  return first ?? err.message;
}
