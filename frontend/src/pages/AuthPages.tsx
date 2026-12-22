import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { ShieldCheck, UserRound, Briefcase, Settings2, Mail, Smartphone, ArrowLeft } from 'lucide-react';
import { PublicLayout } from '@/components/PublicLayout';
import { Button, Card, Input, Label, FieldError, Badge } from '@/components/ui/primitives';
import { useAuth } from '@/contexts/AuthContext';
import { api, ApiError, setSessionToken } from '@/lib/api';
import type { User, UserRole, AppLang } from '@/types';

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { login, demoLogin, demoModeEnabled, setUser } = useAuth();
  const [mode, setMode] = useState<'password' | 'otp'>('password');
  const [error, setError] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState<UserRole | null>(null);

  // OTP state
  const [mobile, setMobile] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [demoOtpHint, setDemoOtpHint] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);

  const form = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const redirectForRole = (u: User) => {
    if (u.role === 'admin') navigate('/admin');
    else if (u.role === 'officer') navigate('/officer');
    else navigate('/dashboard');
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

  const onDemo = async (role: UserRole) => {
    setError(null);
    setDemoLoading(role);
    try {
      const u = await demoLogin(role);
      redirectForRole(u);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Demo sign-in unavailable');
    } finally {
      setDemoLoading(null);
    }
  };

  const onRequestOtp = async () => {
    setError(null);
    setOtpBusy(true);
    try {
      const res = await api.post<{ message: string; demo_otp_preview?: string }>('/auth/otp/request', {
        mobile,
        purpose: 'login',
      });
      setOtpSent(true);
      setDemoOtpHint(res.demo_otp_preview ?? null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to send OTP');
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
      setError(err instanceof ApiError ? err.message : 'Invalid or expired OTP');
    } finally {
      setOtpBusy(false);
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-16 grid lg:grid-cols-12 gap-8 items-start">
        <Card className="lg:col-span-7 p-6 sm:p-8 space-y-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-teal-deep dark:text-white tracking-tight">
              {t('auth.loginTitle')}
            </h1>
            <p className="text-sm text-muted-foreground mt-1.5">{t('auth.loginSubtitle')}</p>
          </div>

          <div className="grid grid-cols-2 rounded-xl border border-border bg-ivory p-1 dark:bg-[#082223]">
            <button
              type="button"
              onClick={() => { setMode('password'); setError(null); }}
              className={`inline-flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition-colors ${mode === 'password' ? 'bg-teal-deep text-white dark:bg-mint dark:text-teal-deep' : 'text-ink dark:text-mint'}`}
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              {t('auth.passwordTab')}
            </button>
            <button
              type="button"
              onClick={() => { setMode('otp'); setError(null); }}
              className={`inline-flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition-colors ${mode === 'otp' ? 'bg-teal-deep text-white dark:bg-mint dark:text-teal-deep' : 'text-ink dark:text-mint'}`}
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              {t('auth.otpTab')}
            </button>
          </div>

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
                <FieldError message={form.formState.errors.email?.message} />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label htmlFor="login-password" className="mb-0">{t('auth.password')}</Label>
                  <Link to="/forgot-password" className="text-xs font-semibold text-teal-primary hover:underline dark:text-mint">
                    {t('auth.forgotLink')}
                  </Link>
                </div>
                <Input id="login-password" type="password" autoComplete="current-password" {...form.register('password')} />
                <FieldError message={form.formState.errors.password?.message} />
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
                  placeholder="9000000001"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                />
              </div>
              {!otpSent ? (
                <Button type="button" size="lg" className="w-full" onClick={onRequestOtp} disabled={otpBusy || mobile.length < 10}>
                  {otpBusy ? t('app.loading') : t('auth.sendOtp')}
                </Button>
              ) : (
                <>
                  {demoOtpHint && (
                    <div className="rounded-xl border border-mint bg-teal-soft p-3 text-xs text-teal-deep dark:bg-teal-deep/60 dark:text-mint">
                      <p className="font-semibold">{t('auth.otpSentHint')}</p>
                      <p className="mt-1 font-extrabold text-sm tracking-widest">DEMO OTP: {demoOtpHint}</p>
                    </div>
                  )}
                  <div>
                    <Label htmlFor="otp-code">{t('auth.otpCode')}</Label>
                    <Input
                      id="otp-code"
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
            <Link to="/register" className="font-bold text-teal-primary hover:underline dark:text-mint">
              {t('nav.register')}
            </Link>
          </p>
        </Card>

        <Card className="lg:col-span-5 p-6 space-y-4 bg-teal-soft/50 dark:bg-[#0B2A2B]">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-extrabold text-teal-deep dark:text-white flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-teal-primary dark:text-mint" aria-hidden="true" />
              {t('auth.demoAccessTitle')}
            </h2>
            <Badge variant={demoModeEnabled ? 'success' : 'neutral'}>
              {demoModeEnabled ? 'Active' : 'Disabled'}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">{t('auth.demoAccessNote')}</p>

          {demoModeEnabled ? (
            <div className="space-y-2.5 pt-1">
              <Button
                type="button"
                variant="primary"
                className="w-full justify-start"
                disabled={demoLoading !== null}
                onClick={() => onDemo('citizen')}
              >
                <UserRound className="h-4 w-4" aria-hidden="true" />
                {demoLoading === 'citizen' ? t('app.loading') : t('auth.demoCitizen')}
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="w-full justify-start"
                disabled={demoLoading !== null}
                onClick={() => onDemo('officer')}
              >
                <Briefcase className="h-4 w-4" aria-hidden="true" />
                {demoLoading === 'officer' ? t('app.loading') : t('auth.demoOfficer')}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="w-full justify-start"
                disabled={demoLoading !== null}
                onClick={() => onDemo('admin')}
              >
                <Settings2 className="h-4 w-4" aria-hidden="true" />
                {demoLoading === 'admin' ? t('app.loading') : t('auth.demoAdmin')}
              </Button>
            </div>
          ) : (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
              Demo quick-entry is disabled by server configuration (DEMO_MODE_ENABLED=false).
            </p>
          )}
        </Card>
      </div>
    </PublicLayout>
  );
}

const registerSchema = z
  .object({
    name: z.string().min(2, 'Enter your full name'),
    email: z.string().email('Enter a valid email address'),
    mobile: z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit fictional demo mobile number'),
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
      navigate('/onboarding');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Registration failed');
    }
  };

  return (
    <PublicLayout>
      <div className="max-w-lg mx-auto px-4 py-12">
        <Card className="p-6 sm:p-8 space-y-5">
          <div>
            <h1 className="text-2xl font-extrabold text-teal-deep dark:text-white">{t('auth.registerTitle')}</h1>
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
              <FieldError message={form.formState.errors.name?.message} />
            </div>
            <div>
              <Label htmlFor="reg-email">{t('auth.email')}</Label>
              <Input id="reg-email" type="email" {...form.register('email')} />
              <FieldError message={form.formState.errors.email?.message} />
            </div>
            <div>
              <Label htmlFor="reg-mobile">{t('auth.mobile')}</Label>
              <Input id="reg-mobile" type="tel" placeholder="9800000010" {...form.register('mobile')} />
              <FieldError message={form.formState.errors.mobile?.message} />
            </div>
            <div>
              <Label htmlFor="reg-pass">{t('auth.password')}</Label>
              <Input id="reg-pass" type="password" {...form.register('password')} />
              <FieldError message={form.formState.errors.password?.message} />
            </div>
            <div>
              <Label htmlFor="reg-pass2">{t('auth.confirmPassword')}</Label>
              <Input id="reg-pass2" type="password" {...form.register('password_confirmation')} />
              <FieldError message={form.formState.errors.password_confirmation?.message} />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? t('app.loading') : t('nav.register')}
            </Button>
          </form>
          <p className="text-sm text-center text-muted-foreground">
            {t('auth.hasAccount')}{' '}
            <Link to="/login" className="font-bold text-teal-primary hover:underline dark:text-mint">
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
          <Link to="/login" className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-primary hover:underline dark:text-mint">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {t('nav.login')}
          </Link>
          <div>
            <h1 className="text-2xl font-extrabold text-teal-deep dark:text-white">{t('auth.forgotTitle')}</h1>
            <p className="text-sm text-muted-foreground mt-1">{t('auth.forgotSubtitle')}</p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="fp-email">{t('auth.email')}</Label>
              <Input id="fp-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={busy}>
              {busy ? t('app.loading') : 'Send Reset Link'}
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
