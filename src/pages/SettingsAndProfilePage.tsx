import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, Moon, Save, Smartphone, Sun, Trash2 } from 'lucide-react';
import { AvatarUploader } from '@/components/profile/AvatarUploader';
import { DeleteAccountDialog } from '@/components/profile/DeleteAccountDialog';
import { PwaInstallGuide } from '@/components/pwa/PwaInstallGuide';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/feedback';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { useAuth } from '@/features/auth/AuthContext';
import { useTheme } from '@/hooks/useTheme';
import { COMMON_TIMEZONES } from '@/lib/timezone';
import { useProfilesStore } from '@/stores';
import type { WeightUnit } from '@/types/database';
import { toast } from 'sonner';

export function SettingsAndProfilePage() {
  const { profile, refreshProfile, signOut, deleteAccount } = useAuth();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(profile?.full_name ?? '');
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [goals, setGoals] = useState(profile?.goals ?? '');
  const [timezone, setTimezone] = useState(profile?.timezone ?? 'America/New_York');
  const [unit, setUnit] = useState<WeightUnit>(profile?.preferred_unit ?? 'lb');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const saving = useProfilesStore((s) => s.saving);
  const updateProfile = useProfilesStore((s) => s.updateProfile);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    try {
      await updateProfile(profile.id, {
        full_name: fullName.trim() || profile.full_name,
        bio: bio.trim(),
        goals: goals.trim(),
        timezone,
        preferred_unit: unit,
      });
      await refreshProfile();
      toast.success('Profile and preferences saved');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save profile');
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={profile?.role === 'trainer' ? 'Settings' : 'Profile & Settings'}
        description="Manage your account details, measurement units, time zone, and appearance."
      />

      <Card>
        <CardHeader>
          <div className="space-y-4">
            <div>
              <div className="flex items-center gap-2">
                <CardTitle>{profile?.full_name}</CardTitle>
                <Badge className="capitalize">{profile?.role}</Badge>
              </div>
              <CardDescription>{profile?.email}</CardDescription>
            </div>
            {profile && (
              <AvatarUploader
                userId={profile.id}
                name={profile.full_name}
                avatarUrl={profile.avatar_url}
                onUpdated={async () => {
                  await refreshProfile();
                }}
              />
            )}
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="prof-name">Full name</Label>
              <Input
                id="prof-name"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            {profile?.role === 'trainer' ? (
              <div className="space-y-1.5">
                <Label htmlFor="prof-bio">Coaching bio</Label>
                <Textarea
                  id="prof-bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Shown to clients on invitations and profile cards."
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label htmlFor="prof-goals">Training goals</Label>
                <Textarea
                  id="prof-goals"
                  value={goals}
                  onChange={(e) => setGoals(e.target.value)}
                  placeholder="e.g. Build strength, run a 5K, train 4x/week consistently"
                />
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="prof-tz">Time Zone</Label>
                <NativeSelect
                  id="prof-tz"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  {!COMMON_TIMEZONES.includes(timezone as (typeof COMMON_TIMEZONES)[number]) && (
                    <option value={timezone}>{timezone}</option>
                  )}
                  {COMMON_TIMEZONES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prof-unit">Weight &amp; distance units</Label>
                <NativeSelect
                  id="prof-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value as WeightUnit)}
                >
                  <option value="lb">Imperial (lb / mi)</option>
                  <option value="kg">Metric (kg / km)</option>
                </NativeSelect>
              </div>
            </div>

            <Button type="submit" disabled={saving}>
              <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save changes'}
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>Choose light, dark, or match your device theme.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-surface p-1">
              {(['light', 'dark', 'system'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTheme(t)}
                  className={`inline-flex items-center justify-center gap-x-1.5 rounded-md py-2 px-3 text-xs font-medium capitalize transition-all cursor-pointer ${
                    theme === t
                      ? 'bg-layer font-semibold text-primary shadow-2xs'
                      : 'text-muted-foreground-1 hover:text-foreground'
                  }`}
                >
                  {t === 'light' && <Sun className="size-3.5" />}
                  {t === 'dark' && <Moon className="size-3.5" />}
                  {t}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>
              Sign out of your SpotMe session on this device.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" className="w-full text-destructive" onClick={handleSignOut}>
              <LogOut className="h-4 w-4" /> Sign out of SpotMe
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Animated iOS & Android PWA Installation Guide */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Smartphone className="h-4 w-4 text-primary" /> Install SpotMe App
          </CardTitle>
          <CardDescription>
            Add SpotMe to your iOS or Android home screen for full-screen, offline-ready workouts.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PwaInstallGuide />
        </CardContent>
      </Card>

      {/* Danger Zone: Permanent Account Deletion */}
      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="text-destructive">Delete account</CardTitle>
          <CardDescription>
            {profile?.role === 'trainer'
              ? 'Permanently delete your account, profile photo, workout plans, and coaching data. You must unlink all clients first.'
              : 'Permanently delete your account, profile photo, workout history, and personal data. This cannot be undone.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="destructive" onClick={() => setDeleteDialogOpen(true)}>
            <Trash2 className="h-4 w-4" /> Delete account
          </Button>
        </CardContent>
      </Card>

      {profile && (
        <DeleteAccountDialog
          open={deleteDialogOpen}
          onOpenChange={setDeleteDialogOpen}
          profile={profile}
          onDeleteAccount={deleteAccount}
          onDeleted={() => {
            toast.success('Your account and data have been permanently deleted');
            navigate('/login', { replace: true });
          }}
          onManageClients={(statusParam) => {
            const suffix = statusParam && statusParam !== 'active' ? `?status=${statusParam}` : '';
            navigate(`/trainer/clients${suffix}`);
          }}
        />
      )}
    </div>
  );
}
