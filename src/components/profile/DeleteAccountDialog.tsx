import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Loader2, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import {
  AccountDeletionBlockedError,
  fetchAccountDeletionStatus,
  type AccountDeletionStatus,
} from '@/lib/accountDeletion';
import type { Profile } from '@/types/database';

interface DeleteAccountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profile: Profile;
  onDeleteAccount: () => Promise<void>;
  onDeleted: () => void;
  onManageClients: (statusParam?: 'active' | 'paused' | 'all') => void;
}

function formatLinkedClientsSummary(status: AccountDeletionStatus): string {
  const total = status.linked_client_count;
  const noun = total === 1 ? 'linked client' : 'linked clients';
  const parts: string[] = [];
  if (status.active_client_count > 0) {
    parts.push(`${status.active_client_count} active`);
  }
  if (status.paused_client_count > 0) {
    parts.push(`${status.paused_client_count} paused`);
  }
  if (parts.length > 0) {
    return `You currently have ${total} ${noun} (${parts.join(', ')}).`;
  }
  return `You currently have ${total} ${noun}.`;
}

export function DeleteAccountDialog({
  open,
  onOpenChange,
  profile,
  onDeleteAccount,
  onDeleted,
  onManageClients,
}: DeleteAccountDialogProps) {
  const [status, setStatus] = useState<AccountDeletionStatus | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setCheckingStatus(true);
    setStatusError(null);
    try {
      const next = await fetchAccountDeletionStatus();
      setStatus(next);
    } catch (err) {
      setStatus(null);
      setStatusError(
        err instanceof Error ? err.message : 'Unable to check account deletion eligibility.'
      );
    } finally {
      setCheckingStatus(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setConfirmText('');
    setDeleteError(null);
    setStatus(null);
    void loadStatus();
  }, [open, loadStatus]);

  const handleOpenChange = (next: boolean) => {
    if (deleting) return;
    onOpenChange(next);
  };

  const handleConfirmDelete = async () => {
    if (deleting || confirmText.trim() !== 'DELETE') return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteAccount();
      onOpenChange(false);
      onDeleted();
    } catch (err) {
      if (err instanceof AccountDeletionBlockedError) {
        if (typeof err.linkedClientCount === 'number' && err.linkedClientCount > 0) {
          setStatus({
            can_delete: false,
            role: profile.role,
            linked_client_count: err.linkedClientCount,
            active_client_count: err.activeClientCount ?? 0,
            paused_client_count: err.pausedClientCount ?? 0,
            reason: err.message,
          });
        } else {
          void loadStatus();
        }
        setDeleteError(err.message);
      } else {
        setDeleteError(
          err instanceof Error ? err.message : 'Failed to delete account. Please try again.'
        );
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleGoToClients = () => {
    const statusParam: 'active' | 'paused' | 'all' =
      status && status.active_client_count === 0 && status.paused_client_count > 0
        ? 'paused'
        : status && status.active_client_count > 0 && status.paused_client_count > 0
          ? 'all'
          : 'active';
    onOpenChange(false);
    onManageClients(statusParam);
  };

  const isBlockedTrainer = Boolean(status && !status.can_delete);
  const canConfirm = Boolean(status?.can_delete && confirmText.trim() === 'DELETE' && !deleting);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            Delete account
          </DialogTitle>
          <DialogDescription>
            {isBlockedTrainer
              ? 'Unlink all clients before permanently deleting your trainer account.'
              : 'This permanently deletes your SpotMe account and all associated data.'}
          </DialogDescription>
        </DialogHeader>

        {checkingStatus ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking account status...
          </div>
        ) : statusError ? (
          <div className="space-y-4">
            <div
              role="alert"
              className="rounded-lg border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-destructive"
            >
              {statusError}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => handleOpenChange(false)}>
                Close
              </Button>
              <Button variant="outline" onClick={() => void loadStatus()}>
                Try again
              </Button>
            </DialogFooter>
          </div>
        ) : isBlockedTrainer && status ? (
          <div className="space-y-4">
            <div
              role="alert"
              className="space-y-2 rounded-lg border border-warning/40 bg-warning/10 p-4 text-sm text-foreground"
            >
              <p className="font-semibold">{formatLinkedClientsSummary(status)}</p>
              <p className="text-muted-foreground">
                Trainers must unlink all clients before deleting their account. Once every client
                link is ended, return here to permanently erase your account and data.
              </p>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => handleOpenChange(false)}>
                Close
              </Button>
              <Button onClick={handleGoToClients}>
                <Users className="h-4 w-4" /> Manage clients
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2 rounded-lg border border-destructive/30 bg-destructive/5 p-3.5 text-sm">
              <p className="font-semibold text-foreground">
                The following data will be permanently erased:
              </p>
              <ul className="list-disc space-y-1 ps-5 text-muted-foreground">
                <li>Your login credentials, profile details, and profile photo</li>
                {profile.role === 'trainer' ? (
                  <>
                    <li>All workout plans, custom exercises, and client invitations</li>
                    <li>All availability schedules, appointments, and private notes</li>
                    <li>All coaching feedback, notifications, and email history</li>
                  </>
                ) : (
                  <>
                    <li>All workout sessions, logged sets, and bodyweight history</li>
                    <li>All appointments, trainer links, and notifications</li>
                  </>
                )}
              </ul>
              <p className="pt-1 text-xs font-medium text-destructive">
                This action is permanent and cannot be undone.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="delete-account-confirm">
                Type <span className="font-bold">DELETE</span> to confirm
              </Label>
              <Input
                id="delete-account-confirm"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="DELETE"
                autoComplete="off"
                disabled={deleting}
              />
            </div>

            {deleteError && (
              <p role="alert" className="text-sm font-medium text-destructive">
                {deleteError}
              </p>
            )}

            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={deleting}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={handleConfirmDelete}
                disabled={!canConfirm}
              >
                {deleting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Deleting account...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-4 w-4" /> Permanently delete account
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
