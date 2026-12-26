import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, PageHeader, Skeleton } from '@/components/ui/feedback';
import { Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs-switch';
import { useAuth } from '@/features/auth/AuthContext';
import { useNotificationsStore } from '@/stores';
import type { NotificationPreferences } from '@/types/database';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';

const PREF_ROWS: Array<{
  key: keyof Omit<NotificationPreferences, 'user_id' | 'updated_at'>;
  label: string;
  description: string;
}> = [
  {
    key: 'in_app_enabled',
    label: 'In-app notifications',
    description: 'Show updates inside the SpotMe notification center',
  },
  {
    key: 'email_invitations',
    label: 'Invitation emails',
    description: 'Emails when invitations are sent or accepted',
  },
  {
    key: 'email_plan_updates',
    label: 'Workout plan updates',
    description: 'Emails when new plans or updates are assigned',
  },
  {
    key: 'email_workout_activity',
    label: 'Completed workouts',
    description: 'Emails when clients complete workouts',
  },
  {
    key: 'email_appointments',
    label: 'Appointment changes',
    description: 'Emails for bookings, reschedules, and cancellations',
  },
  {
    key: 'email_reminders',
    label: 'Session reminders',
    description: 'Automated 24-hour and 1-hour reminders before sessions',
  },
  {
    key: 'email_feedback',
    label: 'Coaching feedback',
    description: 'Emails when a trainer leaves feedback on a workout',
  },
];

export function NotificationsPage() {
  const { profile } = useAuth();

  const items = useNotificationsStore((s) => s.items);
  const loading = useNotificationsStore((s) => s.loading);
  const saving = useNotificationsStore((s) => s.saving);
  const prefs = useNotificationsStore((s) =>
    profile?.id ? (s.preferencesByUserId[profile.id] ?? null) : null
  );
  const fetchByUser = useNotificationsStore((s) => s.fetchByUser);
  const fetchPreferences = useNotificationsStore((s) => s.fetchPreferences);
  const markRead = useNotificationsStore((s) => s.markRead);
  const markAllRead = useNotificationsStore((s) => s.markAllRead);
  const upsertPreferences = useNotificationsStore((s) => s.upsertPreferences);

  useEffect(() => {
    if (!profile?.id) return;
    fetchByUser(profile.id).catch(() => {});
    fetchPreferences(profile.id).catch(() => {});
  }, [profile?.id, fetchByUser, fetchPreferences]);

  const handleMarkRead = (id: string) => {
    markRead(id).catch(() => {});
  };

  const handleMarkAllRead = async () => {
    if (!profile?.id) return;
    try {
      await markAllRead(profile.id);
      toast.success('All notifications marked read');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to mark notifications read');
    }
  };

  const handleUpdatePref = async (patch: Partial<NotificationPreferences>) => {
    if (!profile?.id) return;
    try {
      await upsertPreferences(profile.id, patch);
      toast.success('Notification preferences saved');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to update preferences');
    }
  };

  const unreadCount = items.filter((n) => !n.read_at).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Notifications"
        description="Stay up to date on invitations, workouts, feedback, and appointments."
        actions={
          unreadCount > 0 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={handleMarkAllRead}
              disabled={saving}
            >
              <CheckCheck className="h-4 w-4" /> Mark all read
            </Button>
          ) : undefined
        }
      />

      <Tabs defaultValue="inbox">
        <TabsList>
          <TabsTrigger value="inbox">Inbox {unreadCount > 0 && `(${unreadCount})`}</TabsTrigger>
          <TabsTrigger value="preferences">Preferences</TabsTrigger>
        </TabsList>

        <TabsContent value="inbox" className="space-y-2.5">
          {loading && items.length === 0 ? (
            <Skeleton className="h-48" />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-6 w-6" />}
              title="All caught up"
              description="Notifications about invites, workouts, feedback, and bookings will appear here."
            />
          ) : (
            items.map((item) => {
              const unread = !item.read_at;
              return (
                <Card
                  key={item.id}
                  className={unread ? 'border-primary/35 bg-primary-soft/30' : undefined}
                >
                  <CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        {unread && <span className="h-2 w-2 rounded-full bg-primary" />}
                        <span className="font-bold text-sm text-foreground">{item.title}</span>
                        <Badge variant="outline" className="text-[10px]">
                          {item.type.replaceAll('_', ' ')}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">{item.body}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatDistanceToNow(new Date(item.created_at), { addSuffix: true })}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {item.link_url && (
                        <Button
                          size="sm"
                          variant="soft"
                          asChild
                          onClick={() => unread && handleMarkRead(item.id)}
                        >
                          <Link to={item.link_url}>Open</Link>
                        </Button>
                      )}
                      {unread && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleMarkRead(item.id)}
                        >
                          Mark read
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </TabsContent>

        <TabsContent value="preferences">
          <Card>
            <CardHeader>
              <CardTitle>Notification Preferences</CardTitle>
              <CardDescription>
                Choose which events trigger in-app alerts and transactional emails.
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-border">
              {PREF_ROWS.map((row) => {
                const checked = prefs ? Boolean(prefs[row.key]) : true;
                return (
                  <div
                    key={row.key}
                    className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
                  >
                    <div>
                      <p className="text-sm font-semibold text-foreground">{row.label}</p>
                      <p className="text-xs text-muted-foreground">{row.description}</p>
                    </div>
                    <Switch
                      checked={checked}
                      onCheckedChange={(val) => handleUpdatePref({ [row.key]: val })}
                      aria-label={row.label}
                    />
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
