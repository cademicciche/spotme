import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Flame, Plus, Scale, TrendingUp, Trophy } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState, PageHeader, Skeleton } from '@/components/ui/feedback';
import { Input, NativeSelect } from '@/components/ui/input';
import { useAuth } from '@/features/auth/AuthContext';
import {
  displayToKg,
  estimateOneRepMaxKg,
  formatVolume,
  formatWeight,
  kgToDisplay,
} from '@/lib/units';
import { useBodyweightLogsStore, useWorkoutSessionsStore } from '@/stores';
import { format, startOfWeek, subDays } from 'date-fns';
import { toast } from 'sonner';

const EMPTY_IDS: string[] = [];

export function ClientProgressPage() {
  const { profile } = useAuth();
  const unit = profile?.preferred_unit ?? 'lb';
  const clientId = profile?.id ?? null;

  const [rangeDays, setRangeDays] = useState<number>(90);
  const [selectedExercise, setSelectedExercise] = useState<string>('');
  const [bwInput, setBwInput] = useState('');
  const [initialLoading, setInitialLoading] = useState(true);

  const queryKey = clientId ? `${clientId}:range:${rangeDays}` : '';

  const sessionIds = useWorkoutSessionsStore((s) =>
    queryKey ? (s.idsByQueryKey[queryKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const sessionsById = useWorkoutSessionsStore((s) => s.byId);
  const fetchSessionsByClient = useWorkoutSessionsStore((s) => s.fetchByClient);

  const bwIds = useBodyweightLogsStore((s) =>
    queryKey ? (s.idsByClientQuery[queryKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const bwById = useBodyweightLogsStore((s) => s.byId);
  const bwSaving = useBodyweightLogsStore((s) => s.saving);
  const fetchBodyweightByClient = useBodyweightLogsStore((s) => s.fetchByClient);
  const logBodyweight = useBodyweightLogsStore((s) => s.logBodyweight);

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    setInitialLoading(true);
    const sinceIso =
      rangeDays > 0 ? subDays(new Date(), rangeDays).toISOString() : '2020-01-01T00:00:00Z';
    const key = `${clientId}:range:${rangeDays}`;

    Promise.all([
      fetchSessionsByClient(clientId, {
        queryKey: key,
        sinceIso,
        includeExercisesAndSets: true,
        orderBy: 'completed_at',
        ascending: true,
      }),
      fetchBodyweightByClient(clientId, { sinceIso, queryKey: key }),
    ])
      .catch(() => {})
      .finally(() => {
        if (active) setInitialLoading(false);
      });

    return () => {
      active = false;
    };
  }, [clientId, rangeDays, fetchSessionsByClient, fetchBodyweightByClient]);

  const sessions = useMemo(
    () => sessionIds.map((id) => sessionsById[id]).filter((s) => Boolean(s)),
    [sessionIds, sessionsById]
  );

  const bodyweight = useMemo(
    () => bwIds.map((id) => bwById[id]).filter((b) => Boolean(b)),
    [bwIds, bwById]
  );

  const handleAddBodyweight = async () => {
    if (!clientId) return;
    try {
      const kg = displayToKg(Number(bwInput), unit);
      if (!kg || kg <= 20) throw new Error('Enter a valid bodyweight');
      await logBodyweight({ client_id: clientId, weight_kg: kg });
      setBwInput('');
      toast.success('Bodyweight logged');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Invalid weight');
    }
  };

  const completed = useMemo(
    () => sessions.filter((s) => s.status === 'completed'),
    [sessions]
  );

  // Weekly volume chart data (working sets only)
  const weeklyVolumeData = useMemo(() => {
    const map = new Map<string, { week: string; volume: number; workouts: number }>();
    for (const s of completed) {
      const dt = new Date(s.completed_at ?? s.created_at);
      const wkKey = format(startOfWeek(dt, { weekStartsOn: 1 }), 'MMM d');
      const prev = map.get(wkKey) ?? { week: wkKey, volume: 0, workouts: 0 };
      const dispVol = kgToDisplay(s.total_volume_kg, unit) ?? 0;
      prev.volume = Math.round(prev.volume + dispVol);
      prev.workouts += 1;
      map.set(wkKey, prev);
    }
    return Array.from(map.values());
  }, [completed, unit]);

  // Distinct weighted exercises for progression chart
  const exerciseNames = useMemo(() => {
    const names = new Set<string>();
    for (const s of completed) {
      for (const we of s.workout_exercises ?? []) {
        if (we.measurement_type === 'weight_reps') {
          names.add(we.exercise_name);
        }
      }
    }
    return Array.from(names).sort();
  }, [completed]);

  const activeExName = selectedExercise || exerciseNames[0] || '';

  const exerciseProgressionData = useMemo(() => {
    if (!activeExName) return [];
    const points: Array<{ date: string; weight: number; est1rm: number }> = [];
    for (const s of completed) {
      const matching = (s.workout_exercises ?? []).filter(
        (we) => we.exercise_name === activeExName
      );
      let bestWeightKg = 0;
      let best1RmKg = 0;
      for (const we of matching) {
        for (const ws of we.workout_sets ?? []) {
          if (ws.set_type === 'working' && ws.is_completed && ws.actual_weight_kg) {
            bestWeightKg = Math.max(bestWeightKg, ws.actual_weight_kg);
            if (ws.actual_reps) {
              best1RmKg = Math.max(
                best1RmKg,
                estimateOneRepMaxKg(ws.actual_weight_kg, ws.actual_reps)
              );
            }
          }
        }
      }
      if (bestWeightKg > 0) {
        points.push({
          date: format(new Date(s.completed_at ?? s.created_at), 'MMM d'),
          weight: kgToDisplay(bestWeightKg, unit) ?? 0,
          est1rm: kgToDisplay(best1RmKg, unit) ?? 0,
        });
      }
    }
    return points;
  }, [activeExName, completed, unit]);

  const bodyweightChartData = useMemo(
    () =>
      bodyweight.map((b) => ({
        date: format(new Date(b.logged_at), 'MMM d'),
        weight: kgToDisplay(b.weight_kg, unit) ?? 0,
      })),
    [bodyweight, unit]
  );

  // Streak calculation (consecutive weeks with >= 1 completed workout)
  const weeklyStreak = useMemo(() => {
    const weeks = new Set(
      completed.map((s) =>
        format(startOfWeek(new Date(s.completed_at ?? s.created_at), { weekStartsOn: 1 }), 'yyyy-MM-dd')
      )
    );
    let streak = 0;
    let cursor = startOfWeek(new Date(), { weekStartsOn: 1 });
    while (weeks.has(format(cursor, 'yyyy-MM-dd'))) {
      streak++;
      cursor = subDays(cursor, 7);
    }
    return streak;
  }, [completed]);

  const totalSessions = sessions.length;
  const completionRate =
    totalSessions > 0 ? Math.round((completed.length / totalSessions) * 100) : 0;
  const totalVolumeKg = completed.reduce((acc, s) => acc + Number(s.total_volume_kg || 0), 0);

  const personalRecords = useMemo(() => {
    const bestByExercise = new Map<
      string,
      { name: string; weightKg: number; reps: number; date: string }
    >();
    for (const s of completed) {
      for (const we of s.workout_exercises ?? []) {
        for (const ws of we.workout_sets ?? []) {
          if (ws.set_type === 'working' && ws.is_completed && ws.actual_weight_kg) {
            const cur = bestByExercise.get(we.exercise_name);
            if (!cur || ws.actual_weight_kg > cur.weightKg) {
              bestByExercise.set(we.exercise_name, {
                name: we.exercise_name,
                weightKg: ws.actual_weight_kg,
                reps: ws.actual_reps ?? 0,
                date: format(new Date(s.completed_at ?? s.created_at), 'MMM d, yyyy'),
              });
            }
          }
        }
      }
    }
    return Array.from(bestByExercise.values()).sort((a, b) => b.weightKg - a.weightKg);
  }, [completed]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Progress"
        description={`Training analytics in ${unit.toUpperCase()}. Working volume = sum(weight × reps) for completed working sets.`}
        actions={
          <NativeSelect
            aria-label="Date range"
            value={rangeDays}
            onChange={(e) => setRangeDays(Number(e.target.value))}
            className="w-40"
          >
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={0}>All time</option>
          </NativeSelect>
        }
      />

      {initialLoading && sessions.length === 0 && bodyweight.length === 0 ? (
        <div className="space-y-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-72" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground">Workouts Completed</p>
                <p className="mt-1 text-2xl font-extrabold">{completed.length}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground">Completion Rate</p>
                <p className="mt-1 text-2xl font-extrabold">{completionRate}%</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                  <Flame className="h-3.5 w-3.5 text-primary" /> Weekly Streak
                </p>
                <p className="mt-1 text-2xl font-extrabold">{weeklyStreak}w</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs font-semibold text-muted-foreground">Total Working Volume</p>
                <p className="mt-1 text-2xl font-extrabold">{formatVolume(totalVolumeKg, unit)}</p>
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Weekly Volume Chart */}
            <Card>
              <CardHeader>
                <CardTitle>Weekly Training Volume ({unit})</CardTitle>
                <CardDescription>Completed working sets only</CardDescription>
              </CardHeader>
              <CardContent className="h-64">
                {weeklyVolumeData.length === 0 ? (
                  <EmptyState
                    icon={<TrendingUp className="h-5 w-5" />}
                    title="No volume data yet"
                    description="Complete weighted workouts to chart your weekly tonnage."
                    className="h-full py-6"
                  />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={weeklyVolumeData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-colors-grid-border)" opacity={0.5} />
                      <XAxis dataKey="week" fontSize={12} stroke="var(--muted-foreground-1)" />
                      <YAxis fontSize={12} stroke="var(--muted-foreground-1)" />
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
                        dataKey="volume"
                        name={`Volume (${unit})`}
                        fill="var(--chart-primary)"
                        radius={[6, 6, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>

            {/* Exercise Progression Chart */}
            <Card>
              <CardHeader className="flex-row items-center justify-between gap-2 space-y-0 mobile:flex-col mobile:items-stretch mobile:gap-3">
                <div>
                  <CardTitle>Exercise Strength Progression</CardTitle>
                  <CardDescription>Top set weight &amp; est. 1RM ({unit})</CardDescription>
                </div>
                {exerciseNames.length > 0 && (
                  <NativeSelect
                    value={activeExName}
                    onChange={(e) => setSelectedExercise(e.target.value)}
                    className="w-44 h-9 text-xs mobile:w-full"
                  >
                    {exerciseNames.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </CardHeader>
              <CardContent className="h-64">
                {exerciseProgressionData.length === 0 ? (
                  <EmptyState
                    icon={<Trophy className="h-5 w-5" />}
                    title="No exercise history yet"
                    description="Log weighted sets across workouts to track your strength curve."
                    className="h-full py-6"
                  />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={exerciseProgressionData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-colors-grid-border)" opacity={0.5} />
                      <XAxis dataKey="date" fontSize={12} stroke="var(--muted-foreground-1)" />
                      <YAxis fontSize={12} stroke="var(--muted-foreground-1)" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'var(--card)',
                          borderColor: 'var(--card-line)',
                          color: 'var(--foreground)',
                          borderRadius: '0.75rem',
                          fontSize: '0.75rem',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="weight"
                        name={`Top Weight (${unit})`}
                        stroke="var(--chart-primary)"
                        strokeWidth={2.5}
                        dot={{ r: 4 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="est1rm"
                        name={`Est. 1RM (${unit})`}
                        stroke="var(--chart-5)"
                        strokeDasharray="4 4"
                        strokeWidth={2}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Personal Records */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Trophy className="h-4 w-4 text-primary" /> Best Lifts (Personal Records)
                </CardTitle>
              </CardHeader>
              <CardContent>
                {personalRecords.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Your heaviest completed working set per exercise will appear here.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {personalRecords.slice(0, 8).map((pr) => (
                      <div
                        key={pr.name}
                        className="flex items-center justify-between rounded-xl bg-muted/50 px-3.5 py-2.5 text-sm"
                      >
                        <div>
                          <p className="font-bold">{pr.name}</p>
                          <p className="text-xs text-muted-foreground">{pr.date}</p>
                        </div>
                        <Badge>
                          {formatWeight(pr.weightKg, unit)} × {pr.reps}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Optional Bodyweight Tracking */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Scale className="h-4 w-4 text-primary" /> Bodyweight Trend ({unit})
                </CardTitle>
                <CardDescription>Optional check-ins visible to you and your trainer</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!bwInput) return;
                    handleAddBodyweight();
                  }}
                  className="flex gap-2"
                >
                  <Input
                    type="number"
                    step="0.1"
                    min={50}
                    value={bwInput}
                    onChange={(e) => setBwInput(e.target.value)}
                    placeholder={`Enter weight (${unit})`}
                  />
                  <Button type="submit" disabled={!bwInput || bwSaving}>
                    <Plus className="h-4 w-4" /> Log
                  </Button>
                </form>

                {bodyweightChartData.length === 0 ? (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    No bodyweight entries logged yet.
                  </p>
                ) : (
                  <div className="h-44">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={bodyweightChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-colors-grid-border)" opacity={0.5} />
                        <XAxis dataKey="date" fontSize={11} stroke="var(--muted-foreground-1)" />
                        <YAxis domain={['auto', 'auto']} fontSize={11} stroke="var(--muted-foreground-1)" />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--card)',
                            borderColor: 'var(--card-line)',
                            color: 'var(--foreground)',
                            borderRadius: '0.75rem',
                            fontSize: '0.75rem',
                          }}
                        />
                        <Line
                          type="monotone"
                          dataKey="weight"
                          name={`Weight (${unit})`}
                          stroke="var(--chart-primary)"
                          strokeWidth={2.5}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
