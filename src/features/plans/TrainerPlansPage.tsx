import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ClipboardList,
  Copy,
  Edit3,
  Plus,
  RotateCcw,
  UserCheck,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/ui/feedback';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { useAuth } from '@/features/auth/AuthContext';
import { supabase } from '@/lib/supabase';
import type { PlanDay, TrainerClient, WorkoutPlan } from '@/types/database';
import { format } from 'date-fns';
import { toast } from 'sonner';

interface PlanListRow extends WorkoutPlan {
  current_version?: { id: string; version_number: number } | null;
  plan_assignments?: Array<{ id: string; status: string }>;
}

export function TrainerPlansPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [showArchived, setShowArchived] = useState(false);
  const [assignTargetPlan, setAssignTargetPlan] = useState<PlanListRow | null>(null);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [startDate, setStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [assignNotes, setAssignNotes] = useState('');

  const plansQuery = useQuery({
    queryKey: ['trainer-plans', profile?.id, showArchived],
    enabled: Boolean(profile?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('workout_plans')
        .select(
          '*, current_version:plan_versions!workout_plans_current_version_fkey(id, version_number), plan_assignments(id, status)'
        )
        .eq('trainer_id', profile!.id)
        .eq('is_archived', showArchived)
        .order('updated_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as PlanListRow[];
    },
  });

  const clientsQuery = useQuery({
    queryKey: ['trainer-active-clients-simple', profile?.id],
    enabled: Boolean(profile?.id && assignTargetPlan),
    queryFn: async () => {
      const { data } = await supabase
        .from('trainer_clients')
        .select('client_id, client:profiles!trainer_clients_client_id_fkey(id, full_name, email)')
        .eq('trainer_id', profile!.id)
        .eq('status', 'active');
      return (data ?? []) as unknown as Array<
        Pick<TrainerClient, 'client_id'> & { client: { id: string; full_name: string; email: string } }
      >;
    },
  });

  const archiveMutation = useMutation({
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => {
      const { error } = await supabase
        .from('workout_plans')
        .update({ is_archived: archived })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: (_, vars) => {
      queryClient.invalidateQueries({ queryKey: ['trainer-plans'] });
      toast.success(vars.archived ? 'Plan archived' : 'Plan restored');
    },
  });

  const duplicateMutation = useMutation({
    mutationFn: async (sourcePlan: PlanListRow) => {
      // 1. Create duplicated plan shell
      const { data: newPlan, error: planErr } = await supabase
        .from('workout_plans')
        .insert({
          trainer_id: profile!.id,
          name: `${sourcePlan.name} (Copy)`,
          description: sourcePlan.description,
          duration_weeks: sourcePlan.duration_weeks,
          schedule_mode: sourcePlan.schedule_mode,
          is_template: sourcePlan.is_template,
        })
        .select()
        .single();
      if (planErr || !newPlan) throw planErr ?? new Error('Failed to duplicate plan');

      // 2. Create v1
      const { data: newVer, error: verErr } = await supabase
        .from('plan_versions')
        .insert({
          plan_id: newPlan.id,
          version_number: 1,
          change_notes: `Duplicated from ${sourcePlan.name}`,
          created_by: profile!.id,
        })
        .select()
        .single();
      if (verErr || !newVer) throw verErr ?? new Error('Failed to create version');

      // 3. Copy days and exercises from source current version
      if (sourcePlan.current_version_id) {
        const { data: srcDays } = await supabase
          .from('plan_days')
          .select('*, plan_exercises(*)')
          .eq('plan_version_id', sourcePlan.current_version_id)
          .order('week_number')
          .order('day_order');

        for (const d of (srcDays ?? []) as PlanDay[]) {
          const { data: createdDay } = await supabase
            .from('plan_days')
            .insert({
              plan_version_id: newVer.id,
              week_number: d.week_number,
              day_of_week: d.day_of_week,
              day_order: d.day_order,
              name: d.name,
              notes: d.notes,
              is_rest_day: d.is_rest_day,
            })
            .select()
            .single();

          if (createdDay && d.plan_exercises && d.plan_exercises.length > 0) {
            await supabase.from('plan_exercises').insert(
              d.plan_exercises.map((pe) => ({
                plan_day_id: createdDay.id,
                exercise_id: pe.exercise_id,
                sort_order: pe.sort_order,
                superset_group: pe.superset_group,
                warmup_sets: pe.warmup_sets,
                working_sets: pe.working_sets,
                rep_min: pe.rep_min,
                rep_max: pe.rep_max,
                target_weight_kg: pe.target_weight_kg,
                target_duration_sec: pe.target_duration_sec,
                target_distance_m: pe.target_distance_m,
                rest_seconds: pe.rest_seconds,
                tempo: pe.tempo,
                target_rpe: pe.target_rpe,
                notes: pe.notes,
              }))
            );
          }
        }
      }

      await supabase
        .from('workout_plans')
        .update({ current_version_id: newVer.id })
        .eq('id', newPlan.id);

      return newPlan.id as string;
    },
    onSuccess: (newId) => {
      queryClient.invalidateQueries({ queryKey: ['trainer-plans'] });
      toast.success('Plan duplicated');
      navigate(`/trainer/plans/${newId}`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to duplicate plan'),
  });

  const assignMutation = useMutation({
    mutationFn: async () => {
      if (!assignTargetPlan || !selectedClientId) return;
      const { error } = await supabase.rpc('assign_workout_plan', {
        p_plan_id: assignTargetPlan.id,
        p_client_id: selectedClientId,
        p_start_date: startDate,
        p_notes: assignNotes.trim(),
      });
      if (error) throw error;
      supabase.functions.invoke('send-transactional-email').catch(() => {});
    },
    onSuccess: () => {
      setAssignTargetPlan(null);
      setSelectedClientId('');
      setAssignNotes('');
      queryClient.invalidateQueries({ queryKey: ['trainer-plans'] });
      toast.success('Plan assigned to client');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Assignment failed'),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Workout Plans"
        description="Build reusable, versioned training programs with sets, reps, tempo, and supersets."
        actions={
          <>
            <Button variant="outline" onClick={() => setShowArchived((s) => !s)}>
              <Archive className="h-4 w-4" />
              {showArchived ? 'View Active' : 'View Archived'}
            </Button>
            <Button asChild>
              <Link to="/trainer/plans/new">
                <Plus className="h-4 w-4" /> Create Plan
              </Link>
            </Button>
          </>
        }
      />

      {plansQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-44" />
          ))}
        </div>
      ) : plansQuery.isError ? (
        <ErrorState message={plansQuery.error.message} onRetry={() => plansQuery.refetch()} />
      ) : (plansQuery.data ?? []).length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" />}
          title={showArchived ? 'No archived plans' : 'No workout plans yet'}
          description={
            showArchived
              ? 'Archived plans appear here if you ever want to restore them.'
              : 'Create your first structured workout plan to assign to clients.'
          }
          action={
            !showArchived ? (
              <Button asChild>
                <Link to="/trainer/plans/new">
                  <Plus className="h-4 w-4" /> Create first plan
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(plansQuery.data ?? []).map((plan) => {
            const activeAssignedCount = (plan.plan_assignments ?? []).filter(
              (a) => a.status === 'active'
            ).length;
            return (
              <Card key={plan.id} className="flex flex-col justify-between">
                <CardContent className="flex h-full flex-col justify-between p-5">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={`/trainer/plans/${plan.id}`}
                        className="text-base font-bold text-foreground hover:text-primary"
                      >
                        {plan.name}
                      </Link>
                      <Badge variant="outline">
                        v{plan.current_version?.version_number ?? 1}
                      </Badge>
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">
                      {plan.description || 'No description added.'}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Badge variant="secondary">{plan.duration_weeks} weeks</Badge>
                      <Badge variant="secondary" className="capitalize">
                        {plan.schedule_mode.replace('_', ' ')}
                      </Badge>
                      <Badge variant={activeAssignedCount > 0 ? 'success' : 'outline'}>
                        {activeAssignedCount} active client{activeAssignedCount === 1 ? '' : 's'}
                      </Badge>
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-card-divider pt-3.5">
                    <Button size="sm" asChild>
                      <Link to={`/trainer/plans/${plan.id}`}>
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </Link>
                    </Button>
                    {!plan.is_archived && (
                      <Button
                        size="sm"
                        variant="soft"
                        onClick={() => setAssignTargetPlan(plan)}
                      >
                        <UserCheck className="h-3.5 w-3.5" /> Assign
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => duplicateMutation.mutate(plan)}
                      disabled={duplicateMutation.isPending}
                      aria-label={`Duplicate ${plan.name}`}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        archiveMutation.mutate({ id: plan.id, archived: !plan.is_archived })
                      }
                      aria-label={plan.is_archived ? 'Restore plan' : 'Archive plan'}
                    >
                      {plan.is_archived ? (
                        <RotateCcw className="h-3.5 w-3.5" />
                      ) : (
                        <Archive className="h-3.5 w-3.5 text-muted-foreground" />
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Assign Modal */}
      <Dialog
        open={Boolean(assignTargetPlan)}
        onOpenChange={(open) => !open && setAssignTargetPlan(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign &ldquo;{assignTargetPlan?.name}&rdquo;</DialogTitle>
            <DialogDescription>
              Select an actively linked client and start date.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              assignMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="assign-client">Client</Label>
              <NativeSelect
                id="assign-client"
                required
                value={selectedClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
              >
                <option value="">Choose client...</option>
                {(clientsQuery.data ?? []).map((row) => (
                  <option key={row.client_id} value={row.client_id}>
                    {row.client.full_name} ({row.client.email})
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assign-date">Start date</Label>
              <Input
                id="assign-date"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="assign-note">Notes for client</Label>
              <Textarea
                id="assign-note"
                value={assignNotes}
                onChange={(e) => setAssignNotes(e.target.value)}
                placeholder="Optional coaching instructions..."
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAssignTargetPlan(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!selectedClientId || assignMutation.isPending}>
                {assignMutation.isPending ? 'Assigning...' : 'Assign Plan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
