import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, CheckCircle2, Trophy, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, PageHeader, Skeleton } from '@/components/ui/feedback';
import { NativeSelect } from '@/components/ui/input';
import { useAuth } from '@/features/auth/AuthContext';
import { supabase } from '@/lib/supabase';
import { formatVolume } from '@/lib/units';
import type { Appointment, TrainerClient, WorkoutSession } from '@/types/database';
import { format, startOfWeek, subDays } from 'date-fns';

export function TrainerAnalyticsPage() {
  const { profile } = useAuth();
  const unit = profile?.preferred_unit ?? 'lb';
  const [rangeDays, setRangeDays] = useState(30);

  const analyticsQuery = useQuery({
    queryKey: ['trainer-analytics', profile?.id, rangeDays],
    enabled: Boolean(profile?.id),
    queryFn: async () => {
      const sinceIso = subDays(new Date(), rangeDays).toISOString();
      const [clientsRes, sessionsRes, apptsRes] = await Promise.all([
        supabase
          .from('trainer_clients')
          .select('client_id, client:profiles!trainer_clients_client_id_fkey(id, full_name)')
          .eq('trainer_id', profile!.id)
          .eq('status', 'active'),
        supabase
          .from('workout_sessions')
          .select('*, workout_sets(id, is_pr)')
          .eq('trainer_id', profile!.id)
          .gte('created_at', sinceIso),
        supabase
          .from('appointments')
          .select('*')
          .eq('trainer_id', profile!.id)
          .gte('starts_at', sinceIso),
      ]);

      return {
        clients: (clientsRes.data ?? []) as unknown as Array<
          Pick<TrainerClient, 'client_id'> & { client: { id: string; full_name: string } }
        >,
        sessions: (sessionsRes.data ?? []) as Array<
          WorkoutSession & { workout_sets?: Array<{ id: string; is_pr: boolean }> }
        >,
        appointments: (apptsRes.data ?? []) as Appointment[],
      };
    },
  });

  const data = analyticsQuery.data;

  const stats = useMemo(() => {
    const sessions = data?.sessions ?? [];
    const completed = sessions.filter((s) => s.status === 'completed');
    const adherence =
      sessions.length > 0 ? Math.round((completed.length / sessions.length) * 100) : 0;

    const appts = data?.appointments ?? [];
    const pastAppts = appts.filter((a) => a.status === 'completed' || a.status === 'no_show');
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
    const perClient = (data?.clients ?? []).map((c) => {
      const cs = sessions.filter((s) => s.client_id === c.client_id);
      const done = cs.filter((s) => s.status === 'completed');
      const volKg = done.reduce((acc, s) => acc + Number(s.total_volume_kg || 0), 0);
      const prs = done.reduce(
        (acc, s) => acc + (s.workout_sets ?? []).filter((ws) => ws.is_pr).length,
        0
      );
      return {
        clientId: c.client_id,
        name: c.client.full_name,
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
  }, [data]);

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

      {analyticsQuery.isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-72" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
                    <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                    <XAxis dataKey="week" fontSize={12} />
                    <YAxis allowDecimals={false} fontSize={12} />
                    <Tooltip />
                    <Bar dataKey="completed" name="Completed" fill="#E7480E" radius={[6, 6, 0, 0]} />
                    <Bar
                      dataKey="incomplete"
                      name="Incomplete / Open"
                      fill="#94A3B8"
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
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-border text-xs text-muted-foreground">
                        <th className="py-2 pr-4">Client</th>
                        <th className="py-2 pr-4">Completed</th>
                        <th className="py-2 pr-4">Open / Missed</th>
                        <th className="py-2 pr-4">Working Volume</th>
                        <th className="py-2 text-right">PRs</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.perClient.map((row) => (
                        <tr key={row.clientId} className="border-b border-border/50 last:border-0">
                          <td className="py-3 pr-4 font-bold">
                            <Link
                              to={`/trainer/clients/${row.clientId}`}
                              className="hover:text-primary hover:underline"
                            >
                              {row.name}
                            </Link>
                          </td>
                          <td className="py-3 pr-4">{row.completed}</td>
                          <td className="py-3 pr-4 text-muted-foreground">{row.missedOrOpen}</td>
                          <td className="py-3 pr-4 font-semibold">
                            {formatVolume(row.volumeKg, unit)}
                          </td>
                          <td className="py-3 text-right">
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
