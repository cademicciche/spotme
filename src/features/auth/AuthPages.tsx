import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertCircle, ArrowRight, CheckCircle2, Moon, Sun } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { AvatarUploader } from '@/components/profile/AvatarUploader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert } from '@/components/ui/feedback';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/hooks/useTheme';
import { isSupabaseConfigured } from '@/lib/supabase';
import { COMMON_TIMEZONES, detectBrowserTimezone } from '@/lib/timezone';
import { useProfilesStore, useTrainerAvailabilityStore } from '@/stores';
import { toast } from 'sonner';

function AuthShell({ children }: { children: React.ReactNode }) {
  const { resolvedTheme, toggleTheme } = useTheme();
  return (
    <div className="flex min-h-dvh flex-col bg-background-1">
      <header className="flex items-center justify-between border-b border-navbar-line bg-navbar px-4 py-3.5 sm:px-8 mobile:safe-top">
        <Link to="/" className="focus:outline-hidden">
          <BrandLogo variant="lockup" size="md" />
        </Link>
        <Button
          variant="outline"
          size="icon-sm"
          onClick={toggleTheme}
          aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
        >
          {resolvedTheme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>
      </header>
      <main className="flex flex-1 items-center justify-center px-4 pb-12 pt-6">
        <div className="w-full max-w-md space-y-4">
          {!isSupabaseConfigured && (
            <Alert
              variant="warning"
              icon={<AlertCircle className="size-4" />}
              title="Supabase environment variables not configured"
            >
              <p className="mt-0.5 text-xs opacity-90">
                Copy <code>.env.example</code> to <code>.env</code> and add{' '}
                <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code> to
                enable authentication and database persistence.
              </p>
            </Alert>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [formError, setFormError] = useState<string | null>(null);
  const from = (location.state as { from?: string } | null)?.from;

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: z.infer<typeof loginSchema>) => {
    setFormError(null);
    const { error } = await signIn(values.email, values.password);
    if (error) {
      setFormError(error.message);
      return;
    }
    navigate(from || '/', { replace: true });
  };

  return (
    <AuthShell>
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto mb-3">
            <BrandLogo variant="icon" size="lg" className="shadow-sm" />
          </div>
          <CardTitle className="text-xl">Sign in to SpotMe</CardTitle>
          <CardDescription>
            Enter your email and password to continue.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {formError && <Alert variant="destructive">{formError}</Alert>}
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="coach@example.com"
                {...register('email')}
              />
              {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <Link
                  to="/forgot-password"
                  className="text-xs font-semibold text-primary hover:underline mobile:inline-flex mobile:min-h-11 mobile:items-center mobile:text-sm"
                >
                  Forgot password?
                </Link>
              </div>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                {...register('password')}
              />
              {errors.password && (
                <p className="text-xs text-destructive">{errors.password.message}</p>
              )}
            </div>
            <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
              {isSubmitting ? 'Signing in...' : 'Sign in'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <div className="mt-6 border-t border-card-divider pt-5 text-center text-sm text-muted-foreground-1">
            Are you a personal trainer?{' '}
            <Link to="/register" className="font-semibold text-primary hover:underline">
              Create a trainer account
            </Link>
            <p className="mt-2 text-xs">
              Clients can join using the invite link from their trainer.
            </p>
          </div>
        </CardContent>
      </Card>
    </AuthShell>
  );
}

const registerSchema = z.object({
  fullName: z.string().min(2, 'Enter your full name'),
  email: z.string().email('Enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export function RegisterTrainerPage() {
  const { signUpTrainer } = useAuth();
  const navigate = useNavigate();
  const [formError, setFormError] = useState<string | null>(null);
  const [verificationSent, setVerificationSent] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (values: z.infer<typeof registerSchema>) => {
    setFormError(null);
    const { error, needsVerification } = await signUpTrainer(values);
    if (error) {
      setFormError(error.message);
      return;
    }
    if (needsVerification) {
      setVerificationSent(true);
    } else {
      navigate('/trainer/onboarding', { replace: true });
    }
  };

  return (
    <AuthShell>
      <Card>
        <CardHeader className="text-center">
          <div className="mx-auto mb-3">
            <BrandLogo variant="wordmark" size="lg" />
          </div>
          <CardTitle className="text-xl">Create your trainer account</CardTitle>
          <CardDescription>
            Create workout plans, invite clients, track progress, and manage sessions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {verificationSent ? (
            <div className="space-y-4 py-4 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-bold">Check your email</h2>
              <p className="text-sm text-muted-foreground">
                We sent a verification link to confirm your email address. After confirming, sign in
                to finish setting up your trainer dashboard.
              </p>
              <Button asChild className="w-full">
                <Link to="/login">Go to Sign in</Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              {formError && (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
                  {formError}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="fullName">Full name</Label>
                <Input id="fullName" placeholder="Alex Rivera" {...register('fullName')} />
                {errors.fullName && (
                  <p className="text-xs text-destructive">{errors.fullName.message}</p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="email">Work email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="alex@riverafitness.com"
                  {...register('email')}
                />
                {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Minimum 8 characters"
                  {...register('password')}
                />
                {errors.password && (
                  <p className="text-xs text-destructive">{errors.password.message}</p>
                )}
              </div>
              <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
                {isSubmitting ? 'Creating account...' : 'Create trainer account'}
              </Button>
              <p className="text-center text-sm text-muted-foreground">
                Already have an account?{' '}
                <Link to="/login" className="font-semibold text-primary hover:underline">
                  Sign in
                </Link>
              </p>
            </form>
          )}
        </CardContent>
      </Card>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const res = await requestPasswordReset(email);
    setSubmitting(false);
    if (res.error) {
      setError(res.error.message);
    } else {
      setSent(true);
    }
  };

  return (
    <AuthShell>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Reset your password</CardTitle>
          <CardDescription>
            Enter the email linked to your SpotMe account and we&apos;ll send a reset link.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {sent ? (
            <div className="space-y-4 text-center">
              <p className="text-sm text-muted-foreground">
                If an account exists for <strong>{email}</strong>, a password reset link has been
                sent.
              </p>
              <Button asChild variant="outline" className="w-full">
                <Link to="/login">Back to Sign in</Link>
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && <Alert variant="destructive">{error}</Alert>}
              <div className="space-y-1.5">
                <Label htmlFor="reset-email">Email</Label>
                <Input
                  id="reset-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting ? 'Sending...' : 'Send reset link'}
              </Button>
              <div className="text-center">
                <Link to="/login" className="text-sm font-medium text-primary hover:underline">
                  Back to Sign in
                </Link>
              </div>
            </form>
          )}
        </CardContent>
      </Card>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const { updatePassword } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }
    setSubmitting(true);
    setError(null);
    const res = await updatePassword(password);
    setSubmitting(false);
    if (res.error) {
      setError(res.error.message);
    } else {
      toast.success('Password updated. You can now continue.');
      navigate('/', { replace: true });
    }
  };

  return (
    <AuthShell>
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Choose a new password</CardTitle>
          <CardDescription>Use at least 8 characters for your SpotMe account.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
                {error}
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="new-password">New password</Label>
              <Input
                id="new-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirm-password">Confirm password</Label>
              <Input
                id="confirm-password"
                type="password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? 'Updating...' : 'Update password'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </AuthShell>
  );
}

export function TrainerOnboardingPage() {
  const { profile, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [timezone, setTimezone] = useState(profile?.timezone || detectBrowserTimezone());
  const [unit, setUnit] = useState<'lb' | 'kg'>(profile?.preferred_unit ?? 'lb');
  const [saving, setSaving] = useState(false);

  const updateProfile = useProfilesStore((s) => s.updateProfile);
  const seedDefaultAvailabilityIfEmpty = useTrainerAvailabilityStore(
    (s) => s.seedDefaultAvailabilityIfEmpty
  );

  const handleFinish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      await updateProfile(profile.id, {
        full_name: fullName.trim() || profile.full_name,
        bio: bio.trim(),
        timezone,
        preferred_unit: unit,
        onboarding_completed: true,
      });

      // Seed sensible default Mon-Fri 08:00-17:00 availability if none exists yet
      await seedDefaultAvailabilityIfEmpty(profile.id);

      await refreshProfile();
      toast.success('Trainer profile ready!');
      navigate('/trainer', { replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthShell>
      <Card>
        <CardHeader>
          <div className="mb-2">
            <BrandLogo variant="wordmark" size="md" />
          </div>
          <CardTitle className="text-xl">Finish your trainer setup</CardTitle>
          <CardDescription>
            Clients will see your name and bio on invitations, workout plans, and booking pages.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleFinish} className="space-y-4">
            {profile && (
              <div className="space-y-1.5">
                <Label>Profile photo (optional)</Label>
                <AvatarUploader
                  userId={profile.id}
                  name={fullName.trim() || profile.full_name}
                  avatarUrl={profile.avatar_url}
                  size="lg"
                  onUpdated={async () => {
                    await refreshProfile();
                  }}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="onb-name">Display name</Label>
              <Input
                id="onb-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Coach Alex Rivera"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="onb-bio">Coaching specialty &amp; bio</Label>
              <Textarea
                id="onb-bio"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Strength & hypertrophy coach helping busy professionals build sustainable habits."
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="onb-tz">Time zone</Label>
                <NativeSelect
                  id="onb-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  {!COMMON_TIMEZONES.includes(timezone as (typeof COMMON_TIMEZONES)[number]) && (
                    <option value={timezone}>{timezone}</option>
                  )}
                  {COMMON_TIMEZONES.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="onb-unit">Preferred weight unit</Label>
                <NativeSelect
                  id="onb-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as 'lb' | 'kg')}
                >
                  <option value="lb">Pounds (lb)</option>
                  <option value="kg">Kilograms (kg)</option>
                </NativeSelect>
              </div>
            </div>
            <Button type="submit" size="lg" className="w-full" disabled={saving}>
              {saving ? 'Setting up workspace...' : 'Launch Trainer Dashboard'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        </CardContent>
      </Card>
    </AuthShell>
  );
}
