import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, CheckCircle2, Trophy, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, PageHeader, Skeleton } from '@/components/ui/feedback';
import { NativeSelect } from '@/components/ui/input';
import { useAuth } from '@/features/auth/AuthContext';
import { useDeviceMode } from '@/hooks/useDeviceMode';
import { formatVolume } from '@/lib/units';
import {
  useAppointmentsStore,
  useTrainerClientsStore,
  useWorkoutSessionsStore,
} from '@/stores';
import { format, startOfWeek, subDays } from 'date-fns';

const EMPTY_IDS: string[] = [];

export function TrainerAnalyticsPage() {
  const { profile } = useAuth();
  const { isMobile } = useDeviceMode();
  const unit = profile?.preferred_unit ?? 'lb';
  const trainerId = profile?.id ?? null;
  const [rangeDays, setRangeDays] = useState(30);
  const [initialLoading, setInitialLoading] = useState(true);

  const sessionQueryKey = trainerId ? `trainer-analytics:${trainerId}:${rangeDays}` : '';
  const apptQueryKey = trainerId ? `trainer-analytics:${trainerId}:${rangeDays}` : '';

  const clientIds = useTrainerClientsStore((s) =>
    trainerId ? (s.idsByTrainerId[trainerId] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const clientsById = useTrainerClientsStore((s) => s.byId);
  const fetchClientsByTrainer = useTrainerClientsStore((s) => s.fetchByTrainer);

  const sessionIds = useWorkoutSessionsStore((s) =>
    sessionQueryKey ? (s.idsByQueryKey[sessionQueryKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const sessionsById = useWorkoutSessionsStore((s) => s.byId);
  const fetchTrainerInRange = useWorkoutSessionsStore((s) => s.fetchTrainerInRange);

  const apptIds = useAppointmentsStore((s) =>
    apptQueryKey ? (s.idsByQueryKey[apptQueryKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const apptsById = useAppointmentsStore((s) => s.byId);
  const fetchAppointmentsByTrainer = useAppointmentsStore((s) => s.fetchByTrainer);

  useEffect(() => {
    if (!trainerId) return;
    let active = true;
    setInitialLoading(true);
    const sinceIso = subDays(new Date(), rangeDays).toISOString();
    const key = `trainer-analytics:${trainerId}:${rangeDays}`;

    Promise.all([
      fetchClientsByTrainer(trainerId),
      fetchTrainerInRange(trainerId, sinceIso, key),
      fetchAppointmentsByTrainer(trainerId, { queryKey: key, sinceIso }),
    ])
      .catch(() => {})
      .finally(() => {
        if (active) setInitialLoading(false);
      });

    return () => {
      active = false;
    };
  }, [trainerId, rangeDays, fetchClientsByTrainer, fetchTrainerInRange, fetchAppointmentsByTrainer]);

  const activeClients = useMemo(
    () =>
      clientIds
        .map((id) => clientsById[id])
        .filter((r) => Boolean(r) && r.status === 'active' && Boolean(r.client)),
    [clientIds, clientsById]
  );

  const sessions = useMemo(
    () => sessionIds.map((id) => sessionsById[id]).filter((s) => Boolean(s)),
    [sessionIds, sessionsById]
  );

  const appointments = useMemo(
    () => apptIds.map((id) => apptsById[id]).filter((a) => Boolean(a)),
    [apptIds, apptsById]
  );

  const stats = useMemo(() => {
    const completed = sessions.filter((s) => s.status === 'completed');
    const adherence =
      sessions.length > 0 ? Math.round((completed.length / sessions.length) * 100) : 0;

    const pastAppts = appointments.filter((a) => a.status === 'completed' || a.status === 'no_show');
    const attendanceRate =
      pastAppts.length > 0
        ? Math.round(
            (pastAppts.filter((a) => a.status === 'completed').length / pastAppts.length) * 100
          )
        : 100;

    const prCount = completed.reduce(
      (sum, s) => sum + (s.workout_sets ?? []).filter((ws) => ws.is_pr).length,
      0
    );

    // Weekly completed workouts chart
    const weekMap = new Map<string, { week: string; completed: number; incomplete: number }>();
    for (const s of sessions) {
      const wk = format(
        startOfWeek(new Date(s.completed_at ?? s.created_at), { weekStartsOn: 1 }),
        'MMM d'
      );
      const item = weekMap.get(wk) ?? { week: wk, completed: 0, incomplete: 0 };
      if (s.status === 'completed') item.completed += 1;
      else item.incomplete += 1;
      weekMap.set(wk, item);
    }

    // Per-client adherence table
    const perClient = activeClients.map((c) => {
      const cs = sessions.filter((s) => s.client_id === c.client_id);
      const done = cs.filter((s) => s.status === 'completed');
      const volKg = done.reduce((acc, s) => acc + Number(s.total_volume_kg || 0), 0);
      const prs = done.reduce(
        (acc, s) => acc + (s.workout_sets ?? []).filter((ws) => ws.is_pr).length,
        0
      );
      return {
        clientId: c.client_id,
        name: c.client!.full_name,
        completed: done.length,
        missedOrOpen: cs.length - done.length,
        volumeKg: volKg,
        prs,
      };
    });

    return {
      completedCount: completed.length,
      adherence,
      attendanceRate,
      prCount,
      weeklyChart: Array.from(weekMap.values()),
      perClient,
    };
  }, [activeClients, sessions, appointments]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Coaching Analytics"
        description={`Client adherence, completed workouts, attendance, and PRs (last ${rangeDays} days).`}
        actions={
          <NativeSelect
            aria-label="Analytics range"
            value={rangeDays}
            onChange={(e) => setRangeDays(Number(e.target.value))}
            className="w-40"
          >
            <option value={14}>Last 14 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </NativeSelect>
        }
      />

      {initialLoading && sessions.length === 0 && activeClients.length === 0 ? (
        <div className="space-y-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-72" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mobile:grid-cols-2 mobile:gap-3">
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-semibold text-muted-foreground">Workout Adherence</p>
                <p className="mt-1 text-3xl font-extrabold text-primary">{stats.adherence}%</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Completed Workouts
                </p>
                <p className="mt-1 text-3xl font-extrabold">{stats.completedCount}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-semibold text-muted-foreground">Session Attendance</p>
                <p className="mt-1 text-3xl font-extrabold">{stats.attendanceRate}%</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                  <Trophy className="h-3.5 w-3.5 text-primary" /> Client PRs Hit
                </p>
                <p className="mt-1 text-3xl font-extrabold">{stats.prCount}</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Weekly Client Workout Activity</CardTitle>
              <CardDescription>Completed vs unfinished workout sessions</CardDescription>
            </CardHeader>
            <CardContent className="h-64">
              {stats.weeklyChart.length === 0 ? (
                <EmptyState
                  icon={<BarChart3 className="h-5 w-5" />}
                  title="No workout sessions in this range"
                  description="Client adherence charts populate automatically as clients log assigned workouts."
                  className="h-full py-6"
                />
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.weeklyChart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-colors-grid-border)" opacity={0.5} />
                    <XAxis dataKey="week" fontSize={12} stroke="var(--muted-foreground-1)" />
                    <YAxis allowDecimals={false} fontSize={12} stroke="var(--muted-foreground-1)" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--card)',
                        borderColor: 'var(--card-line)',
                        color: 'var(--foreground)',
                        borderRadius: '0.75rem',
                        fontSize: '0.75rem',
                      }}
                    />
                    <Bar
                      dataKey="completed"
                      name="Completed"
                      fill="var(--chart-primary)"
                      radius={[6, 6, 0, 0]}
                    />
                    <Bar
                      dataKey="incomplete"
                      name="Incomplete / Open"
                      fill="var(--chart-6)"
                      radius={[6, 6, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Client Adherence &amp; Volume</CardTitle>
              <CardDescription>Working-set volume in {unit.toUpperCase()}</CardDescription>
            </CardHeader>
            <CardContent>
              {stats.perClient.length === 0 ? (
                <EmptyState
                  icon={<Users className="h-5 w-5" />}
                  title="No active clients yet"
                  description="Invite clients to track roster adherence and progression here."
                  className="py-8"
                />
              ) : isMobile ? (
                <div className="space-y-2.5">
                  {stats.perClient.map((row) => (
                    <Link
                      key={row.clientId}
                      to={`/trainer/clients/${row.clientId}`}
                      className="block rounded-xl border border-line-2 bg-background-1/60 p-3.5 transition-all active:scale-[0.99] active:border-primary/40"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-bold text-foreground">
                          {row.name}
                        </span>
                        <Badge variant={row.prs > 0 ? 'solid' : 'outline'}>
                          {row.prs} PR{row.prs === 1 ? '' : 's'}
                        </Badge>
                      </div>
                      <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-lg bg-surface/70 p-2.5 text-center">
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-muted-foreground-1">
                            Completed
                          </p>
                          <p className="text-sm font-bold text-foreground">
                            {row.completed}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-muted-foreground-1">
                            Open
                          </p>
                          <p className="text-sm font-bold text-muted-foreground-1">
                            {row.missedOrOpen}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-semibold uppercase text-muted-foreground-1">
                            Volume
                          </p>
                          <p className="truncate text-sm font-bold text-primary">
                            {formatVolume(row.volumeKg, unit)}
                          </p>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-table-line">
                  <table className="min-w-full divide-y divide-table-line text-left text-sm">
                    <thead className="bg-surface/60">
                      <tr className="text-xs font-medium uppercase tracking-wide text-muted-foreground-1">
                        <th className="px-4 py-3">Client</th>
                        <th className="px-4 py-3">Completed</th>
                        <th className="px-4 py-3">Open / Missed</th>
                        <th className="px-4 py-3">Working Volume</th>
                        <th className="px-4 py-3 text-end">PRs</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-table-line">
                      {stats.perClient.map((row) => (
                        <tr key={row.clientId} className="transition-colors hover:bg-muted-hover">
                          <td className="px-4 py-3 font-semibold text-foreground">
                            <Link
                              to={`/trainer/clients/${row.clientId}`}
                              className="hover:text-primary hover:underline"
                            >
                              {row.name}
                            </Link>
                          </td>
                          <td className="px-4 py-3">{row.completed}</td>
                          <td className="px-4 py-3 text-muted-foreground-1">{row.missedOrOpen}</td>
                          <td className="px-4 py-3 font-semibold">
                            {formatVolume(row.volumeKg, unit)}
                          </td>
                          <td className="px-4 py-3 text-end">
                            <Badge variant={row.prs > 0 ? 'solid' : 'outline'}>{row.prs}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
