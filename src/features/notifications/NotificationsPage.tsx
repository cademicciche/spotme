import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, PageHeader, Skeleton } from '@/components/ui/feedback';
import { Switch, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs-switch';
import { useAuth } from '@/features/auth/AuthContext';
import { supabase } from '@/lib/supabase';
import type { NotificationItem, NotificationPreferences } from '@/types/database';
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
  const queryClient = useQueryClient();

  const listQuery = useQuery({
    queryKey: ['notifications-list', profile?.id],
    enabled: Boolean(profile?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('notifications')
        .select('*')
        .eq('user_id', profile!.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as NotificationItem[];
    },
  });

  const prefsQuery = useQuery({
    queryKey: ['notification-prefs', profile?.id],
    enabled: Boolean(profile?.id),
    queryFn: async () => {
      const { data } = await supabase
        .from('notification_preferences')
        .select('*')
        .eq('user_id', profile!.id)
        .maybeSingle();
      return data as NotificationPreferences | null;
    },
  });

  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      await supabase
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('id', id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications-list'] });
      queryClient.invalidateQueries({ queryKey: ['unread-notifications-count'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      await supabase
        .from('notifications')
        .update({ read_at: new Date().toISOString() })
        .eq('user_id', profile!.id)
        .is('read_at', null);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications-list'] });
      queryClient.invalidateQueries({ queryKey: ['unread-notifications-count'] });
      toast.success('All notifications marked read');
    },
  });

  const updatePrefMutation = useMutation({
    mutationFn: async (patch: Partial<NotificationPreferences>) => {
      const { error } = await supabase
        .from('notification_preferences')
        .upsert({ user_id: profile!.id, ...patch });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notification-prefs'] });
      toast.success('Notification preferences saved');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to update preferences'),
  });

  const unreadCount = (listQuery.data ?? []).filter((n) => !n.read_at).length;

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
              onClick={() => markAllReadMutation.mutate()}
              disabled={markAllReadMutation.isPending}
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
          {listQuery.isLoading ? (
            <Skeleton className="h-48" />
          ) : (listQuery.data ?? []).length === 0 ? (
            <EmptyState
              icon={<Bell className="h-6 w-6" />}
              title="All caught up"
              description="Notifications about invites, workouts, feedback, and bookings will appear here."
            />
          ) : (
            listQuery.data!.map((item) => {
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
                          onClick={() => unread && markReadMutation.mutate(item.id)}
                        >
                          <Link to={item.link_url}>Open</Link>
                        </Button>
                      )}
                      {unread && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => markReadMutation.mutate(item.id)}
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
                const checked = prefsQuery.data ? Boolean(prefsQuery.data[row.key]) : true;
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
                      onCheckedChange={(val) => updatePrefMutation.mutate({ [row.key]: val })}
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
