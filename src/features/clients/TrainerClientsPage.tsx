import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ChevronRight,
  Clock,
  Mail,
  RefreshCw,
  Search,
  Unlink,
  UserPlus,
  Users,
  XCircle,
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
import { EmptyState, ErrorState, PageHeader, Skeleton, UserAvatar } from '@/components/ui/feedback';
import { Input, NativeSelect } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs-switch';
import { useAuth } from '@/features/auth/AuthContext';
import {
  InviteClientDialog,
  InviteLinkCopyBanner,
} from '@/features/invitations/InviteClientDialog';
import { getAppOrigin } from '@/lib/supabase';
import { useClientInvitationsStore, useTrainerClientsStore } from '@/stores';
import type { ClientInvitation, InvitationStatus, TrainerClient } from '@/types/database';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';

const EMPTY_IDS: string[] = [];

function getEffectiveInvitationStatus(inv: ClientInvitation): InvitationStatus {
  if (inv.status === 'pending' && new Date(inv.expires_at).getTime() < Date.now()) {
    return 'expired';
  }
  return inv.status;
}

export function TrainerClientsPage() {
  const { profile } = useAuth();
  const [searchParams] = useSearchParams();
  const trainerId = profile?.id ?? null;

  const rawStatusParam = searchParams.get('status');
  const initialStatusFilter =
    rawStatusParam === 'all' ||
    rawStatusParam === 'active' ||
    rawStatusParam === 'paused' ||
    rawStatusParam === 'ended'
      ? rawStatusParam
      : 'active';

  const [inviteOpen, setInviteOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused' | 'ended'>(
    initialStatusFilter
  );
  const [resentLink, setResentLink] = useState<string | null>(null);
  const [unlinkTarget, setUnlinkTarget] = useState<TrainerClient | null>(null);

  const clientIds = useTrainerClientsStore((s) =>
    trainerId ? (s.idsByTrainerId[trainerId] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const clientsById = useTrainerClientsStore((s) => s.byId);
  const clientsLoading = useTrainerClientsStore((s) => s.loading);
  const clientsSaving = useTrainerClientsStore((s) => s.saving);
  const clientsError = useTrainerClientsStore((s) => s.error);
  const fetchClientsByTrainer = useTrainerClientsStore((s) => s.fetchByTrainer);
  const updateRelationshipStatus = useTrainerClientsStore((s) => s.updateRelationshipStatus);

  const invitationIds = useClientInvitationsStore((s) =>
    trainerId ? (s.idsByTrainerId[trainerId] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const invitationsById = useClientInvitationsStore((s) => s.byId);
  const invitationsLoading = useClientInvitationsStore((s) => s.loading);
  const invitationSaving = useClientInvitationsStore((s) => s.saving);
  const fetchInvitationsByTrainer = useClientInvitationsStore((s) => s.fetchByTrainer);
  const resendInvitation = useClientInvitationsStore((s) => s.resendInvitation);
  const revokeInvitation = useClientInvitationsStore((s) => s.revokeInvitation);

  useEffect(() => {
    if (!trainerId) return;
    fetchClientsByTrainer(trainerId).catch(() => {});
    fetchInvitationsByTrainer(trainerId).catch(() => {});
  }, [trainerId, fetchClientsByTrainer, fetchInvitationsByTrainer]);

  const clients = useMemo(
    () => clientIds.map((id) => clientsById[id]).filter((c) => Boolean(c)),
    [clientIds, clientsById]
  );

  const invitations = useMemo(
    () => invitationIds.map((id) => invitationsById[id]).filter((i) => Boolean(i)),
    [invitationIds, invitationsById]
  );

  const handleResend = async (invitationId: string) => {
    try {
      const res = await resendInvitation(invitationId, trainerId ?? undefined, 168);
      setResentLink(`${getAppOrigin()}/invite/${res.raw_token}`);
      toast.success('Invitation resent with a new 7-day link');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to resend invite');
    }
  };

  const handleRevoke = async (invitationId: string) => {
    try {
      await revokeInvitation(invitationId, trainerId ?? undefined);
      toast.success('Invitation revoked');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to revoke invite');
    }
  };

  const handleConfirmUnlink = async () => {
    if (!trainerId || !unlinkTarget) return;
    try {
      await updateRelationshipStatus(trainerId, unlinkTarget.client_id, 'ended');
      toast.success('Client unlinked');
      setUnlinkTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to unlink client');
    }
  };

  const handleResumeClient = async (clientId: string) => {
    if (!trainerId) return;
    try {
      await updateRelationshipStatus(trainerId, clientId, 'active');
      await fetchClientsByTrainer(trainerId);
      toast.success('Client link resumed');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to resume client');
    }
  };

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (!q) return true;
      const name = row.client?.full_name?.toLowerCase() ?? '';
      const email = row.client?.email?.toLowerCase() ?? '';
      const goals = row.client?.goals?.toLowerCase() ?? '';
      return name.includes(q) || email.includes(q) || goals.includes(q);
    });
  }, [clients, search, statusFilter]);

  const pendingInvCount = invitations.filter(
    (inv) => getEffectiveInvitationStatus(inv) === 'pending'
  ).length;

  return (
    <div>
      <PageHeader
        title="Clients"
        description="Manage your roster, review training activity, and invite new clients."
        actions={
          <Button onClick={() => setInviteOpen(true)}>
            <UserPlus className="h-4 w-4" /> Invite client
          </Button>
        }
      />

      {resentLink && (
        <InviteLinkCopyBanner link={resentLink} onDismiss={() => setResentLink(null)} />
      )}

      <Tabs defaultValue="directory">
        <TabsList>
          <TabsTrigger value="directory">
            Directory ({clients.filter((c) => c.status === 'active').length})
          </TabsTrigger>
          <TabsTrigger value="invitations">
            Invitations {pendingInvCount > 0 && `(${pendingInvCount} pending)`}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="directory" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search clients by name, email, or goal..."
                className="pl-10"
              />
            </div>
            <NativeSelect
              aria-label="Filter clients by status"
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as 'all' | 'active' | 'paused' | 'ended')
              }
              className="sm:w-44"
            >
              <option value="active">Active clients</option>
              <option value="paused">Paused</option>
              <option value="ended">Ended</option>
              <option value="all">All statuses</option>
            </NativeSelect>
          </div>

          {clientsLoading && clients.length === 0 ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-32" />
              ))}
            </div>
          ) : clientsError && clients.length === 0 ? (
            <ErrorState
              message={clientsError}
              onRetry={() => trainerId && fetchClientsByTrainer(trainerId)}
            />
          ) : filteredClients.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title={search ? 'No matching clients' : 'No clients in this view yet'}
              description={
                search
                  ? 'Try adjusting your search query or status filter.'
                  : 'Invite your first client to start assigning workout plans and tracking sessions.'
              }
              action={
                !search ? (
                  <Button onClick={() => setInviteOpen(true)}>
                    <UserPlus className="h-4 w-4" /> Invite client
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredClients.map((rel) => {
                const c = rel.client;
                const displayName =
                  c?.full_name ??
                  (rel.status === 'paused'
                    ? 'Paused Client'
                    : rel.status === 'ended'
                      ? 'Former Client'
                      : 'Unknown Client');
                const isActive = rel.status === 'active';

                return (
                  <Card
                    key={rel.id}
                    className="h-full transition-all hover:border-primary/40 hover:shadow-sm"
                  >
                    <CardContent className="flex h-full flex-col justify-between p-5">
                      <div className="flex items-start justify-between gap-3">
                        {isActive ? (
                          <Link
                            to={`/trainer/clients/${rel.client_id}`}
                            className="group flex items-center gap-3 min-w-0"
                          >
                            <UserAvatar name={displayName} avatarUrl={c?.avatar_url} />
                            <div className="min-w-0">
                              <p className="truncate font-bold text-foreground group-hover:text-primary">
                                {displayName}
                              </p>
                              <p className="truncate text-xs text-muted-foreground">{c?.email}</p>
                            </div>
                          </Link>
                        ) : (
                          <div className="flex items-center gap-3 min-w-0">
                            <UserAvatar name={displayName} avatarUrl={c?.avatar_url} />
                            <div className="min-w-0">
                              <p className="truncate font-bold text-foreground">{displayName}</p>
                              {c?.email && (
                                <p className="truncate text-xs text-muted-foreground">{c.email}</p>
                              )}
                            </div>
                          </div>
                        )}
                        <Badge
                          variant={
                            rel.status === 'active'
                              ? 'success'
                              : rel.status === 'paused'
                                ? 'warning'
                                : 'outline'
                          }
                        >
                          {rel.status}
                        </Badge>
                      </div>

                      <p className="mt-3 line-clamp-2 text-xs text-muted-foreground">
                        {rel.status === 'paused'
                          ? 'Link is paused. Resume to restore access or unlink to end the coaching relationship.'
                          : rel.status === 'ended'
                            ? 'Client link has ended.'
                            : c?.goals || 'No training goals added yet.'}
                      </p>

                      <div className="mt-4 flex items-center justify-between gap-2 border-t border-card-divider pt-3 text-xs text-muted-foreground-1">
                        <span>
                          {rel.status === 'ended' && rel.ended_at
                            ? `Ended ${formatDistanceToNow(new Date(rel.ended_at), { addSuffix: true })}`
                            : `Linked ${formatDistanceToNow(new Date(rel.started_at), { addSuffix: true })}`}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {rel.status === 'paused' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={clientsSaving}
                              onClick={() => handleResumeClient(rel.client_id)}
                            >
                              Resume
                            </Button>
                          )}
                          {rel.status !== 'ended' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:text-destructive"
                              disabled={clientsSaving}
                              onClick={() => setUnlinkTarget(rel)}
                            >
                              <Unlink className="h-3.5 w-3.5" /> Unlink
                            </Button>
                          )}
                          {isActive && (
                            <Link
                              to={`/trainer/clients/${rel.client_id}`}
                              className="inline-flex items-center font-semibold text-primary hover:underline"
                            >
                              View <ChevronRight className="h-3.5 w-3.5" />
                            </Link>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="invitations" className="space-y-3">
          {invitationsLoading && invitations.length === 0 ? (
            <div className="space-y-3">
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
            </div>
          ) : invitations.length === 0 ? (
            <EmptyState
              icon={<Mail className="h-6 w-6" />}
              title="No invitations sent yet"
              description="Send an invitation link to add a client to SpotMe."
              action={
                <Button onClick={() => setInviteOpen(true)}>
                  <UserPlus className="h-4 w-4" /> Send first invite
                </Button>
              }
            />
          ) : (
            <div className="space-y-2.5">
              {invitations.map((inv) => {
                const eff = getEffectiveInvitationStatus(inv);
                return (
                  <Card key={inv.id}>
                    <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-foreground">{inv.invitee_name}</span>
                          <Badge
                            variant={
                              eff === 'accepted'
                                ? 'success'
                                : eff === 'pending'
                                  ? 'default'
                                  : eff === 'expired'
                                    ? 'warning'
                                    : 'destructive'
                            }
                          >
                            {eff}
                          </Badge>
                          {inv.initial_plan?.name && (
                            <Badge variant="secondary">Plan: {inv.initial_plan.name}</Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground">{inv.invitee_email}</p>
                        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <Clock className="h-3.5 w-3.5" />
                          {eff === 'accepted' && inv.accepted_at
                            ? `Accepted ${formatDistanceToNow(new Date(inv.accepted_at), { addSuffix: true })}`
                            : `Expires ${formatDistanceToNow(new Date(inv.expires_at), { addSuffix: true })}`}
                          {' • '}Sent {inv.sent_count}×
                        </p>
                      </div>

                      {eff !== 'accepted' && (
                        <div className="flex shrink-0 items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleResend(inv.id)}
                            disabled={invitationSaving}
                          >
                            <RefreshCw className="h-3.5 w-3.5" /> Resend Invite
                          </Button>
                          {eff === 'pending' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:text-destructive"
                              onClick={() => handleRevoke(inv.id)}
                              disabled={invitationSaving}
                            >
                              <XCircle className="h-3.5 w-3.5" /> Revoke
                            </Button>
                          )}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <InviteClientDialog open={inviteOpen} onOpenChange={setInviteOpen} />

      <Dialog
        open={Boolean(unlinkTarget)}
        onOpenChange={(next) => {
          if (!next && !clientsSaving) setUnlinkTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Unlink client?</DialogTitle>
            <DialogDescription>
              Ending your link with{' '}
              <span className="font-semibold text-foreground">
                {unlinkTarget?.client?.full_name ?? 'this client'}
              </span>{' '}
              immediately revokes your access to their profile, workouts, and schedule. They will
              keep their own workout history.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setUnlinkTarget(null)}
              disabled={clientsSaving}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleConfirmUnlink}
              disabled={clientsSaving}
            >
              <Unlink className="h-4 w-4" />
              {clientsSaving ? 'Unlinking...' : 'Unlink client'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
