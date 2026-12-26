import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, ClipboardList, Clock, ShieldAlert, UserCheck, XCircle } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { Skeleton, UserAvatar } from '@/components/ui/feedback';
import { useAuth } from '@/features/auth/AuthContext';
import { supabase } from '@/lib/supabase';
import { getFriendlyErrorMessage } from '@/lib/utils';
import type { InvitationPreview } from '@/types/database';
import { toast } from 'sonner';

export function InviteAcceptPage() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { user, profile, signIn, signUpClient, signOut, refreshProfile } = useAuth();

  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadPreview() {
      if (!token) {
        setLoading(false);
        return;
      }
      setLoading(true);
      const { data, error: rpcError } = await supabase.rpc('preview_client_invitation', {
        p_raw_token: token,
      });
      if (!active) return;
      if (rpcError) {
        setError(rpcError.message);
      } else {
        const inv = (data as InvitationPreview | null) ?? null;
        setPreview(inv);
        if (inv?.invitee_name) setFullName(inv.invitee_name);
      }
      setLoading(false);
    }
    loadPreview();
    return () => {
      active = false;
    };
  }, [token]);

  const handleAccept = async () => {
    if (!token) return;
    setAccepting(true);
    setError(null);
    const { error: acceptError } = await supabase.rpc('accept_client_invitation', {
      p_raw_token: token,
    });
    setAccepting(false);
    if (acceptError) {
      setError(acceptError.message);
      return;
    }
    await refreshProfile();
    toast.success('Invitation accepted! Welcome to SpotMe.');
    navigate('/client', { replace: true });
  };

  const handleAuthAndAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview || !token) return;
    setSubmitting(true);
    setError(null);

    try {
      if (mode === 'signup') {
        const { error: signUpErr, needsVerification } = await signUpClient({
          email: preview.invitee_email,
          password,
          fullName: fullName.trim() || preview.invitee_name,
          inviteToken: token,
        });
        if (signUpErr) {
          setError(signUpErr.message);
          setSubmitting(false);
          return;
        }
        if (needsVerification) {
          setVerificationSent(true);
          setSubmitting(false);
          return;
        }
      } else {
        const { error: signInErr } = await signIn(preview.invitee_email, password);
        if (signInErr) {
          setError(signInErr.message);
          setSubmitting(false);
          return;
        }
      }

      const { error: acceptErr } = await supabase.rpc('accept_client_invitation', {
        p_raw_token: token,
      });
      if (acceptErr) {
        setError(acceptErr.message);
        setSubmitting(false);
        return;
      }

      await refreshProfile();
      toast.success(`You are now training with ${preview.trainer_name}!`);
      navigate('/client', { replace: true });
    } catch (err) {
      setError(getFriendlyErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const signedInEmailMatches =
    user &&
    preview &&
    user.email?.toLowerCase().trim() === preview.invitee_email.toLowerCase().trim();

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-10">
      <div className="mb-6">
        <BrandLogo variant="lockup" size="lg" />
      </div>

      <Card className="w-full max-w-md">
        {loading ? (
          <CardContent className="space-y-4 p-6">
            <Skeleton className="h-12 w-12 rounded-full mx-auto" />
            <Skeleton className="h-6 w-3/4 mx-auto" />
            <Skeleton className="h-20 w-full" />
          </CardContent>
        ) : !preview ? (
          <CardContent className="space-y-4 p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/12 text-destructive">
              <XCircle className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-bold">Invitation not found</h1>
            <p className="text-sm text-muted-foreground">
              This invitation link is invalid or malformed. Ask your trainer to send a fresh invite.
            </p>
            <Button asChild variant="outline" className="w-full">
              <Link to="/login">Go to Sign in</Link>
            </Button>
          </CardContent>
        ) : preview.status !== 'pending' ? (
          <CardContent className="space-y-4 p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-700">
              {preview.status === 'accepted' ? (
                <CheckCircle2 className="h-6 w-6 text-emerald-600" />
              ) : (
                <Clock className="h-6 w-6" />
              )}
            </div>
            <h1 className="text-lg font-bold capitalize">Invitation {preview.status}</h1>
            <p className="text-sm text-muted-foreground">
              {preview.status === 'accepted'
                ? 'This invitation has already been accepted. Sign in to access your client dashboard.'
                : preview.status === 'expired'
                  ? 'This invitation link has expired. Ask your trainer to resend your invite.'
                  : 'This invitation was revoked by the trainer.'}
            </p>
            <Button asChild className="w-full">
              <Link to="/login">Sign in to SpotMe</Link>
            </Button>
          </CardContent>
        ) : verificationSent ? (
          <CardContent className="space-y-4 p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/12 text-emerald-600">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-bold">Verify your email to finish</h1>
            <p className="text-sm text-muted-foreground">
              We sent a verification email to <strong>{preview.invitee_email}</strong>. Click the
              link in your inbox and you&apos;ll be returned right here to accept your invitation.
            </p>
          </CardContent>
        ) : (
          <>
            <CardHeader className="text-center">
              <div className="mx-auto mb-3">
                <UserAvatar
                  name={preview.trainer_name}
                  avatarUrl={preview.trainer_avatar}
                  size="lg"
                />
              </div>
              <Badge className="mx-auto mb-2">Trainer Invitation</Badge>
              <CardTitle className="text-xl">{preview.trainer_name} invited you</CardTitle>
              <CardDescription>
                {preview.trainer_bio ||
                  'Join SpotMe to follow your personalized workout plans, log sets, and book sessions.'}
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-5">
              {preview.initial_plan_name && (
                <div className="flex items-center gap-3 rounded-xl border border-primary/20 bg-primary-soft/60 p-3.5 text-sm">
                  <ClipboardList className="h-5 w-5 shrink-0 text-primary" />
                  <div>
                    <p className="font-semibold text-foreground">Initial plan included</p>
                    <p className="text-xs text-muted-foreground">{preview.initial_plan_name}</p>
                  </div>
                </div>
              )}

              {error && (
                <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {user ? (
                signedInEmailMatches ? (
                  profile?.role === 'trainer' ? (
                    <div className="space-y-3 text-center">
                      <p className="text-sm text-muted-foreground">
                        You are signed in as a trainer account. Client invitations must be accepted
                        with a client account.
                      </p>
                      <Button variant="outline" className="w-full" onClick={() => signOut()}>
                        Sign out
                      </Button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="rounded-xl bg-muted p-3 text-center text-sm">
                        Signed in as <strong>{user.email}</strong>
                      </div>
                      <Button
                        className="w-full"
                        size="lg"
                        onClick={handleAccept}
                        disabled={accepting}
                      >
                        <UserCheck className="h-4 w-4" />
                        {accepting ? 'Accepting...' : 'Accept invitation & open dashboard'}
                      </Button>
                    </div>
                  )
                ) : (
                  <div className="space-y-3 text-center">
                    <p className="text-sm text-muted-foreground">
                      This invite was sent to <strong>{preview.invitee_email}</strong>, but you are
                      signed in as <strong>{user.email}</strong>.
                    </p>
                    <Button variant="outline" className="w-full" onClick={() => signOut()}>
                      Sign out and switch account
                    </Button>
                  </div>
                )
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
                    <button
                      type="button"
                      onClick={() => setMode('signup')}
                      className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        mode === 'signup'
                          ? 'bg-card text-primary shadow-2xs'
                          : 'text-muted-foreground'
                      }`}
                    >
                      New to SpotMe
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('signin')}
                      className={`rounded-lg py-2 text-xs font-semibold transition-colors cursor-pointer ${
                        mode === 'signin'
                          ? 'bg-card text-primary shadow-2xs'
                          : 'text-muted-foreground'
                      }`}
                    >
                      Existing account
                    </button>
                  </div>

                  <form onSubmit={handleAuthAndAccept} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="inv-email">Invited email</Label>
                      <Input id="inv-email" value={preview.invitee_email} readOnly disabled />
                    </div>
                    {mode === 'signup' && (
                      <div className="space-y-1.5">
                        <Label htmlFor="inv-name">Your name</Label>
                        <Input
                          id="inv-name"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                        />
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label htmlFor="inv-pass">
                        {mode === 'signup' ? 'Create password' : 'Password'}
                      </Label>
                      <Input
                        id="inv-pass"
                        type="password"
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                      />
                    </div>
                    <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                      {submitting
                        ? 'Connecting...'
                        : mode === 'signup'
                          ? 'Create account & accept invite'
                          : 'Sign in & accept invite'}
                    </Button>
                  </form>
                </>
              )}
            </CardContent>
          </>
        )}
      </Card>
    </div>
  );
}
