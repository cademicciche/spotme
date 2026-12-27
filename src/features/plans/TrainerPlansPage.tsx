import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Archive,
  ClipboardList,
  Copy,
  Edit3,
  Plus,
  RotateCcw,
  Trash2,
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
import {
  usePlanAssignmentsStore,
  useTrainerClientsStore,
  useWorkoutPlansStore,
  type WorkoutPlanRecord,
} from '@/stores';
import { format } from 'date-fns';
import { toast } from 'sonner';

const EMPTY_IDS: string[] = [];

export function TrainerPlansPage() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const trainerId = profile?.id ?? null;

  const [showArchived, setShowArchived] = useState(false);
  const [assignTargetPlan, setAssignTargetPlan] = useState<WorkoutPlanRecord | null>(null);
  const [deleteTargetPlan, setDeleteTargetPlan] = useState<WorkoutPlanRecord | null>(null);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [startDate, setStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [assignNotes, setAssignNotes] = useState('');

  const planIds = useWorkoutPlansStore((s) =>
    trainerId ? (s.planIdsByTrainerId[trainerId] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const plansById = useWorkoutPlansStore((s) => s.plansById);
  const plansLoading = useWorkoutPlansStore((s) => s.loading);
  const plansSaving = useWorkoutPlansStore((s) => s.saving);
  const plansError = useWorkoutPlansStore((s) => s.error);
  const fetchPlansByTrainer = useWorkoutPlansStore((s) => s.fetchPlansByTrainer);
  const setPlanArchived = useWorkoutPlansStore((s) => s.setPlanArchived);
  const duplicatePlan = useWorkoutPlansStore((s) => s.duplicatePlan);
  const deletePlan = useWorkoutPlansStore((s) => s.deletePlan);

  const clientIds = useTrainerClientsStore((s) =>
    trainerId ? (s.idsByTrainerId[trainerId] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const clientsById = useTrainerClientsStore((s) => s.byId);
  const fetchClientsByTrainer = useTrainerClientsStore((s) => s.fetchByTrainer);

  const assignSaving = usePlanAssignmentsStore((s) => s.saving);
  const assignWorkoutPlan = usePlanAssignmentsStore((s) => s.assignWorkoutPlan);
  const removeAssignmentsForPlan = usePlanAssignmentsStore((s) => s.removeAssignmentsForPlan);

  useEffect(() => {
    if (!trainerId) return;
    fetchPlansByTrainer(trainerId).catch(() => {});
  }, [trainerId, fetchPlansByTrainer]);

  useEffect(() => {
    if (trainerId && assignTargetPlan) {
      fetchClientsByTrainer(trainerId).catch(() => {});
    }
  }, [trainerId, assignTargetPlan, fetchClientsByTrainer]);

  const visiblePlans = useMemo(
    () =>
      planIds
        .map((id) => plansById[id])
        .filter((p) => Boolean(p) && p.is_archived === showArchived),
    [planIds, plansById, showArchived]
  );

  const activeClients = useMemo(
    () =>
      clientIds
        .map((id) => clientsById[id])
        .filter((r) => Boolean(r) && r.status === 'active' && Boolean(r.client)),
    [clientIds, clientsById]
  );

  const handleArchiveToggle = async (id: string, archived: boolean) => {
    try {
      await setPlanArchived(id, archived);
      toast.success(archived ? 'Plan archived' : 'Plan restored');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to update plan');
    }
  };

  const handleDuplicate = async (sourcePlan: WorkoutPlanRecord) => {
    if (!trainerId) return;
    try {
      const newId = await duplicatePlan(sourcePlan, trainerId);
      toast.success('Plan duplicated');
      navigate(`/trainer/plans/${newId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to duplicate plan');
    }
  };

  const handleDeletePlan = async () => {
    if (!deleteTargetPlan) return;
    try {
      await deletePlan(deleteTargetPlan.id);
      removeAssignmentsForPlan(deleteTargetPlan.id);
      toast.success(`"${deleteTargetPlan.name}" permanently deleted`);
      setDeleteTargetPlan(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to delete plan');
    }
  };

  const handleAssign = async () => {
    if (!assignTargetPlan || !selectedClientId || !trainerId) return;
    try {
      await assignWorkoutPlan({
        plan_id: assignTargetPlan.id,
        client_id: selectedClientId,
        trainer_id: trainerId,
        start_date: startDate,
        notes: assignNotes,
      });
      setAssignTargetPlan(null);
      setSelectedClientId('');
      setAssignNotes('');
      toast.success('Plan assigned to client');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Assignment failed');
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Workout Plans"
        description="Build reusable training programs with sets, reps, tempo, and supersets."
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

      {plansLoading && planIds.length === 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-44" />
          ))}
        </div>
      ) : plansError && planIds.length === 0 ? (
        <ErrorState
          message={plansError}
          onRetry={() => trainerId && fetchPlansByTrainer(trainerId)}
        />
      ) : visiblePlans.length === 0 ? (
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
          {visiblePlans.map((plan) => {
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
                      onClick={() => handleDuplicate(plan)}
                      disabled={plansSaving}
                      aria-label={`Duplicate ${plan.name}`}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => handleArchiveToggle(plan.id, !plan.is_archived)}
                      aria-label={plan.is_archived ? 'Restore plan' : 'Archive plan'}
                      title={plan.is_archived ? 'Restore plan' : 'Archive plan'}
                    >
                      {plan.is_archived ? (
                        <RotateCcw className="h-3.5 w-3.5" />
                      ) : (
                        <Archive className="h-3.5 w-3.5 text-muted-foreground" />
                      )}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setDeleteTargetPlan(plan)}
                      disabled={plansSaving}
                      aria-label={`Delete ${plan.name}`}
                      title="Delete plan permanently"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Permanent Delete Plan Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTargetPlan)}
        onOpenChange={(open) => !open && setDeleteTargetPlan(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete &ldquo;{deleteTargetPlan?.name}&rdquo; permanently?</DialogTitle>
            <DialogDescription>
              This permanently removes the plan, all of its versions, workout days, exercises, and
              client assignments from the database. Past completed workout logs stay intact. If you
              only want to hide this plan, archive it instead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTargetPlan(null)}
              disabled={plansSaving}
            >
              Cancel
            </Button>
            {deleteTargetPlan && !deleteTargetPlan.is_archived && (
              <Button
                type="button"
                variant="secondary"
                disabled={plansSaving}
                onClick={async () => {
                  const id = deleteTargetPlan.id;
                  setDeleteTargetPlan(null);
                  await handleArchiveToggle(id, true);
                }}
              >
                <Archive className="h-4 w-4" /> Archive Instead
              </Button>
            )}
            <Button
              type="button"
              variant="destructive"
              disabled={plansSaving}
              onClick={handleDeletePlan}
            >
              <Trash2 className="h-4 w-4" />
              {plansSaving ? 'Deleting...' : 'Delete Permanently'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Assign Modal */}
      <Dialog
        open={Boolean(assignTargetPlan)}
        onOpenChange={(open) => !open && setAssignTargetPlan(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Assign &ldquo;{assignTargetPlan?.name}&rdquo;</DialogTitle>
            <DialogDescription>
              Choose a client and start date.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAssign();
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
                {activeClients.map((row) => (
                  <option key={row.client_id} value={row.client_id}>
                    {row.client!.full_name} ({row.client!.email})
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
              <Button type="submit" disabled={!selectedClientId || assignSaving}>
                {assignSaving ? 'Assigning...' : 'Assign Plan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
