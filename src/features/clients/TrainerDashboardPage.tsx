import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  Mail,
  UserPlus,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, PageHeader, Skeleton, UserAvatar } from '@/components/ui/feedback';
import { useAuth } from '@/features/auth/AuthContext';
import { InviteClientDialog } from '@/features/invitations/InviteClientDialog';
import { formatDateTimeInTz } from '@/lib/timezone';
import { formatVolume } from '@/lib/units';
import {
  useAppointmentsStore,
  useClientInvitationsStore,
  useTrainerClientsStore,
  useWorkoutSessionsStore,
} from '@/stores';
import { formatDistanceToNow, subDays } from 'date-fns';

const EMPTY_IDS: string[] = [];

export function TrainerDashboardPage() {
  const { profile } = useAuth();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);

  const unit = profile?.preferred_unit ?? 'lb';
  const tz = profile?.timezone ?? 'America/New_York';
  const trainerId = profile?.id ?? null;

  const activeClients = useTrainerClientsStore((s) =>
    trainerId ? (s.activeCountByTrainerId[trainerId] ?? 0) : 0
  );
  const pendingInvites = useClientInvitationsStore((s) =>
    trainerId ? (s.pendingCountByTrainerId[trainerId] ?? 0) : 0
  );

  const apptQueryKey = trainerId ? `trainer-upcoming:${trainerId}` : '';
  const apptIds = useAppointmentsStore((s) =>
    apptQueryKey ? (s.idsByQueryKey[apptQueryKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const apptsById = useAppointmentsStore((s) => s.byId);

  const recentWorkoutsKey = trainerId ? `trainer-recent-completed:${trainerId}` : '';
  const recentWorkoutIds = useWorkoutSessionsStore((s) =>
    recentWorkoutsKey ? (s.idsByQueryKey[recentWorkoutsKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const sessionsById = useWorkoutSessionsStore((s) => s.byId);

  const fetchActiveCountByTrainer = useTrainerClientsStore((s) => s.fetchActiveCountByTrainer);
  const fetchPendingCountByTrainer = useClientInvitationsStore((s) => s.fetchPendingCountByTrainer);
  const fetchAppointmentsByTrainer = useAppointmentsStore((s) => s.fetchByTrainer);
  const fetchTrainerRecentCompleted = useWorkoutSessionsStore(
    (s) => s.fetchTrainerRecentCompleted
  );

  useEffect(() => {
    if (!trainerId) return;
    let active = true;
    const sevenDaysAgo = subDays(new Date(), 7).toISOString();

    Promise.all([
      fetchActiveCountByTrainer(trainerId),
      fetchPendingCountByTrainer(trainerId),
      fetchAppointmentsByTrainer(trainerId, {
        queryKey: `trainer-upcoming:${trainerId}`,
        upcomingOnly: true,
        limit: 5,
      }),
      fetchTrainerRecentCompleted(trainerId, sevenDaysAgo, 8),
    ])
      .catch(() => {})
      .finally(() => {
        if (active) setInitialLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    trainerId,
    fetchActiveCountByTrainer,
    fetchPendingCountByTrainer,
    fetchAppointmentsByTrainer,
    fetchTrainerRecentCompleted,
  ]);

  const upcomingAppointments = useMemo(
    () => apptIds.map((id) => apptsById[id]).filter((a) => Boolean(a)),
    [apptIds, apptsById]
  );

  const recentCompletedWorkouts = useMemo(
    () => recentWorkoutIds.map((id) => sessionsById[id]).filter((s) => Boolean(s)),
    [recentWorkoutIds, sessionsById]
  );

  const isLoading =
    initialLoading &&
    upcomingAppointments.length === 0 &&
    recentCompletedWorkouts.length === 0 &&
    activeClients === 0 &&
    pendingInvites === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${profile?.full_name.split(' ')[0] ?? 'Coach'}`}
        description="Here is your coaching overview across active clients, sessions, and workouts."
        actions={
          <>
            <Button onClick={() => setInviteOpen(true)}>
              <UserPlus className="h-4 w-4" /> Invite Client
            </Button>
            <Button variant="outline" asChild>
              <Link to="/trainer/plans/new">
                <ClipboardList className="h-4 w-4" /> New Plan
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/trainer/calendar">
                <Calendar className="h-4 w-4" /> Schedule
              </Link>
            </Button>
          </>
        }
      />

      {/* Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {isLoading ? (
          [1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-28" />)
        ) : (
          <>
            <StatCard
              label="Active Clients"
              value={String(activeClients)}
              icon={<Users className="h-5 w-5 text-primary" />}
              to="/trainer/clients"
            />
            <StatCard
              label="Upcoming Sessions"
              value={String(upcomingAppointments.length)}
              icon={<Calendar className="h-5 w-5 text-primary" />}
              to="/trainer/calendar"
            />
            <StatCard
              label="Workouts (7d)"
              value={String(recentCompletedWorkouts.length)}
              icon={<CheckCircle2 className="h-5 w-5 text-emerald-600" />}
              to="/trainer/analytics"
            />
            <StatCard
              label="Pending Invites"
              value={String(pendingInvites)}
              icon={<Mail className="h-5 w-5 text-amber-600" />}
              to="/trainer/clients"
            />
          </>
        )}
      </div>

      {/* Upcoming Sessions & Recent Activity */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Upcoming Sessions</CardTitle>
              <CardDescription>Next scheduled appointments ({tz})</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/trainer/calendar">
                Calendar <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-36" />
            ) : upcomingAppointments.length === 0 ? (
              <EmptyState
                icon={<Clock className="h-5 w-5" />}
                title="No upcoming sessions"
                description="Set your weekly availability or book directly with a client."
                className="py-8"
              />
            ) : (
              <div className="space-y-2.5">
                {upcomingAppointments.map((appt) => (
                  <div
                    key={appt.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-card-line bg-layer p-3.5 transition-colors hover:bg-layer-hover"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        name={appt.client?.full_name ?? 'Client'}
                        avatarUrl={appt.client?.avatar_url}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{appt.title}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {appt.client?.full_name} • {formatDateTimeInTz(appt.starts_at, tz)}
                        </p>
                      </div>
                    </div>
                    <Badge>{appt.status}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0">
            <div>
              <CardTitle>Recent Completed Workouts</CardTitle>
              <CardDescription>Click to review prescribed vs actual sets</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/trainer/clients">
                All clients <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <Skeleton className="h-36" />
            ) : recentCompletedWorkouts.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 className="h-5 w-5" />}
                title="No completed workouts this week"
                description="Assigned client workouts completed in the past 7 days will appear here."
                className="py-8"
              />
            ) : (
              <div className="space-y-2.5">
                {recentCompletedWorkouts.map((session) => (
                  <Link
                    key={session.id}
                    to={`/trainer/clients/${session.client_id}?session=${session.id}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-card-line bg-layer p-3.5 transition-colors hover:border-primary/40 hover:bg-layer-hover"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar
                        name={session.client?.full_name ?? 'Client'}
                        avatarUrl={session.client?.avatar_url}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">
                          {session.client?.full_name} — {session.title}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {session.total_working_sets} sets •{' '}
                          {formatVolume(session.total_volume_kg, unit)} •{' '}
                          {session.completed_at
                            ? formatDistanceToNow(new Date(session.completed_at), {
                                addSuffix: true,
                              })
                            : 'Just now'}
                        </p>
                      </div>
                    </div>
                    <Badge variant="success">Review</Badge>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <InviteClientDialog open={inviteOpen} onOpenChange={setInviteOpen} />
    </div>
  );
}

function StatCard({
  label,
  value,
  icon,
  to,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  to: string;
}) {
  return (
    <Link to={to} className="group block focus:outline-hidden">
      <Card className="transition-all hover:border-primary/40 hover:shadow-xs">
        <CardContent className="flex items-center justify-between p-4 md:p-5">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground-1">
              {label}
            </p>
            <p className="mt-1.5 text-2xl font-extrabold text-foreground sm:text-3xl">{value}</p>
          </div>
          <div className="inline-flex size-11 items-center justify-center rounded-lg border border-primary/15 bg-primary/10">
            {icon}
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
