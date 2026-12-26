import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronRight,
  Clock,
  Mail,
  RefreshCw,
  Search,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { EmptyState, ErrorState, PageHeader, Skeleton, UserAvatar } from '@/components/ui/feedback';
import { Input, NativeSelect } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs-switch';
import { useAuth } from '@/features/auth/AuthContext';
import {
  InviteClientDialog,
  InviteLinkCopyBanner,
} from '@/features/invitations/InviteClientDialog';
import { getAppOrigin, supabase } from '@/lib/supabase';
import type { ClientInvitation, InvitationStatus, TrainerClient } from '@/types/database';
import { formatDistanceToNow } from 'date-fns';
import { toast } from 'sonner';

function getEffectiveInvitationStatus(inv: ClientInvitation): InvitationStatus {
  if (inv.status === 'pending' && new Date(inv.expires_at).getTime() < Date.now()) {
    return 'expired';
  }
  return inv.status;
}

export function TrainerClientsPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const [inviteOpen, setInviteOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paused' | 'ended'>('active');
  const [resentLink, setResentLink] = useState<string | null>(null);

  const clientsQuery = useQuery({
    queryKey: ['trainer-clients', profile?.id],
    enabled: Boolean(profile?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('trainer_clients')
        .select('*, client:profiles!trainer_clients_client_id_fkey(*)')
        .eq('trainer_id', profile!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as TrainerClient[];
    },
  });

  const invitationsQuery = useQuery({
    queryKey: ['trainer-invitations', profile?.id],
    enabled: Boolean(profile?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('client_invitations')
        .select('*, initial_plan:workout_plans(id, name)')
        .eq('trainer_id', profile!.id)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as ClientInvitation[];
    },
  });

  const resendMutation = useMutation({
    mutationFn: async (invitationId: string) => {
      const { data, error } = await supabase.rpc('resend_client_invitation', {
        p_invitation_id: invitationId,
        p_expires_in_hours: 168,
      });
      if (error) throw error;
      supabase.functions.invoke('send-transactional-email').catch(() => {});
      return data as { raw_token: string };
    },
    onSuccess: (res) => {
      setResentLink(`${getAppOrigin()}/invite/${res.raw_token}`);
      queryClient.invalidateQueries({ queryKey: ['trainer-invitations'] });
      toast.success('Invitation resent with a fresh 7-day token');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to resend invite'),
  });

  const revokeMutation = useMutation({
    mutationFn: async (invitationId: string) => {
      const { error } = await supabase.rpc('revoke_client_invitation', {
        p_invitation_id: invitationId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trainer-invitations'] });
      toast.success('Invitation revoked');
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Failed to revoke invite'),
  });

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (clientsQuery.data ?? []).filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (!q) return true;
      const name = row.client?.full_name?.toLowerCase() ?? '';
      const email = row.client?.email?.toLowerCase() ?? '';
      const goals = row.client?.goals?.toLowerCase() ?? '';
      return name.includes(q) || email.includes(q) || goals.includes(q);
    });
  }, [clientsQuery.data, search, statusFilter]);

  const pendingInvCount = (invitationsQuery.data ?? []).filter(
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
            Directory ({(clientsQuery.data ?? []).filter((c) => c.status === 'active').length})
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

          {clientsQuery.isLoading ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <Skeleton key={n} className="h-32" />
              ))}
            </div>
          ) : clientsQuery.isError ? (
            <ErrorState
              message={clientsQuery.error.message}
              onRetry={() => clientsQuery.refetch()}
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
                return (
                  <Link key={rel.id} to={`/trainer/clients/${rel.client_id}`} className="group">
                    <Card className="h-full transition-all hover:border-primary/40 hover:shadow-sm">
                      <CardContent className="flex h-full flex-col justify-between p-5">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <UserAvatar
                              name={c?.full_name ?? 'Client'}
                              avatarUrl={c?.avatar_url}
                            />
                            <div className="min-w-0">
                              <p className="truncate font-bold text-foreground group-hover:text-primary">
                                {c?.full_name ?? 'Unknown Client'}
                              </p>
                              <p className="truncate text-xs text-muted-foreground">{c?.email}</p>
                            </div>
                          </div>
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
                          {c?.goals || 'No training goals added yet.'}
                        </p>

                        <div className="mt-4 flex items-center justify-between border-t border-card-divider pt-3 text-xs text-muted-foreground-1">
                          <span>
                            Linked {formatDistanceToNow(new Date(rel.started_at), { addSuffix: true })}
                          </span>
                          <span className="inline-flex items-center font-semibold text-primary">
                            View <ChevronRight className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="invitations" className="space-y-3">
          {invitationsQuery.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-20" />
              <Skeleton className="h-20" />
            </div>
          ) : (invitationsQuery.data ?? []).length === 0 ? (
            <EmptyState
              icon={<Mail className="h-6 w-6" />}
              title="No invitations sent yet"
              description="Send a secure single-use invitation link to onboard a client onto SpotMe."
              action={
                <Button onClick={() => setInviteOpen(true)}>
                  <UserPlus className="h-4 w-4" /> Send first invite
                </Button>
              }
            />
          ) : (
            <div className="space-y-2.5">
              {(invitationsQuery.data ?? []).map((inv) => {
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
                            onClick={() => resendMutation.mutate(inv.id)}
                            disabled={resendMutation.isPending}
                          >
                            <RefreshCw className="h-3.5 w-3.5" /> Resend &amp; New Link
                          </Button>
                          {eff === 'pending' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:text-destructive"
                              onClick={() => revokeMutation.mutate(inv.id)}
                              disabled={revokeMutation.isPending}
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
    </div>
  );
}
