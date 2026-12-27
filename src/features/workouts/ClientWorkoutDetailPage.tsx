import { useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, MessageSquare, Trophy } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorState, Skeleton } from '@/components/ui/feedback';
import { useAuth } from '@/features/auth/AuthContext';
import { formatDistance, formatDuration, formatVolume, formatWeight } from '@/lib/units';
import { getSessionMode } from '@/lib/sessionMode';
import { useWorkoutSessionsStore } from '@/stores';
import { format } from 'date-fns';

export function ClientWorkoutDetailPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { profile } = useAuth();
  const unit = profile?.preferred_unit ?? 'lb';

  const session = useWorkoutSessionsStore((s) =>
    sessionId ? (s.byId[sessionId] ?? null) : null
  );
  const detailLoading = useWorkoutSessionsStore((s) => s.detailLoading);
  const error = useWorkoutSessionsStore((s) => s.error);
  const fetchSessionById = useWorkoutSessionsStore((s) => s.fetchSessionById);

  useEffect(() => {
    if (!sessionId) return;
    fetchSessionById(sessionId, { includeFeedback: true }).catch(() => {});
  }, [sessionId, fetchSessionById]);

  if (detailLoading && !session) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!session) {
    return (
      <ErrorState
        message={error ?? undefined}
        onRetry={() => sessionId && fetchSessionById(sessionId, { includeFeedback: true })}
      />
    );
  }

  const s = session;

  return (
    <div className="space-y-5">
      <Link
        to="/client/workouts"
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" /> Back to workouts
      </Link>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-xl">{s.title}</CardTitle>
              <CardDescription>
                Completed {format(new Date(s.completed_at ?? s.created_at), 'EEEE, MMM d, yyyy • h:mm a')}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              {getSessionMode(s) === 'trainer_led' && (
                <Badge variant="navy">Trainer-led</Badge>
              )}
              <Badge variant="success">Completed</Badge>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2.5">
            <div className="rounded-lg bg-surface p-3">
              <p className="text-[11px] text-muted-foreground-1">Duration</p>
              <p className="text-base font-extrabold">{formatDuration(s.duration_seconds)}</p>
            </div>
            <div className="rounded-lg bg-surface p-3">
              <p className="text-[11px] text-muted-foreground-1">Volume</p>
              <p className="text-base font-extrabold">{formatVolume(s.total_volume_kg, unit)}</p>
            </div>
            <div className="rounded-lg bg-surface p-3">
              <p className="text-[11px] text-muted-foreground-1">Working Sets</p>
              <p className="text-base font-extrabold">
                {s.total_working_sets} ({s.total_reps} reps)
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {[...(s.workout_exercises ?? [])]
            .sort((a, b) => a.sort_order - b.sort_order)
            .map((ex) => (
              <div key={ex.id} className="rounded-xl border border-card-line p-4">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="font-bold">{ex.exercise_name}</h3>
                  {ex.is_skipped && <Badge variant="warning">Skipped</Badge>}
                </div>
                <div className="space-y-1.5">
                  {[...(ex.workout_sets ?? [])]
                    .sort((a, b) => a.set_number - b.set_number)
                    .map((ws) => (
                      <div
                        key={ws.id}
                        className="flex items-center justify-between rounded-lg bg-muted/45 px-3 py-2 text-xs"
                      >
                        <span className="font-semibold">
                          Set #{ws.set_number}{' '}
                          {ws.set_type === 'warmup' && (
                            <span className="text-muted-foreground">(Warmup)</span>
                          )}
                        </span>
                        <span className="flex items-center gap-2 font-bold">
                          {ex.measurement_type === 'duration'
                            ? formatDuration(ws.actual_duration_sec)
                            : ex.measurement_type === 'distance_duration'
                              ? `${formatDistance(ws.actual_distance_m, unit)} • ${formatDuration(ws.actual_duration_sec)}`
                              : `${ws.actual_weight_kg != null ? formatWeight(ws.actual_weight_kg, unit) : 'BW'} × ${ws.actual_reps ?? '—'}`}
                          {ws.is_pr && (
                            <Badge variant="solid" className="gap-0.5">
                              <Trophy className="h-3 w-3" /> PR
                            </Badge>
                          )}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            ))}

          {(s.workout_feedback ?? []).length > 0 && (
            <div className="border-t border-border pt-4">
              <h3 className="mb-2.5 flex items-center gap-2 text-sm font-bold">
                <MessageSquare className="h-4 w-4 text-primary" /> Trainer Feedback
              </h3>
              <div className="space-y-2">
                {s.workout_feedback!.map((fb) => (
                  <div key={fb.id} className="rounded-lg border border-primary/20 bg-primary/10 p-3.5 text-sm">
                    <p>{fb.comment}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {fb.trainer?.full_name ?? 'Trainer'} •{' '}
                      {format(new Date(fb.created_at), 'MMM d, yyyy')}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
