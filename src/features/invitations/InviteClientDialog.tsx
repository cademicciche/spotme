import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Link2, Mail, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input, Label, NativeSelect } from '@/components/ui/input';
import { useAuth } from '@/features/auth/AuthContext';
import { getAppOrigin } from '@/lib/supabase';
import { useClientInvitationsStore, useWorkoutPlansStore } from '@/stores';
import { toast } from 'sonner';

const EMPTY_IDS: string[] = [];

interface InviteClientDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function InviteClientDialog({ open, onOpenChange }: InviteClientDialogProps) {
  const { profile } = useAuth();

  const plansById = useWorkoutPlansStore((s) => s.plansById);
  const planIds = useWorkoutPlansStore((s) =>
    profile?.id ? (s.planIdsByTrainerId[profile.id] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const fetchPlansByTrainer = useWorkoutPlansStore((s) => s.fetchPlansByTrainer);
  const createInvitation = useClientInvitationsStore((s) => s.createInvitation);
  const submitting = useClientInvitationsStore((s) => s.saving);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [planId, setPlanId] = useState('');
  const [createdLink, setCreatedLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (profile?.id && open) {
      fetchPlansByTrainer(profile.id).catch(() => {});
    }
  }, [profile?.id, open, fetchPlansByTrainer]);

  const plans = useMemo(
    () =>
      planIds
        .map((id) => plansById[id])
        .filter((p) => Boolean(p) && !p.is_archived && Boolean(p.current_version_id))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [planIds, plansById]
  );

  const resetAndClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      setName('');
      setEmail('');
      setPlanId('');
      setCreatedLink(null);
      setCopied(false);
    }
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const result = await createInvitation({
        trainerId: profile?.id,
        invitee_name: name.trim(),
        invitee_email: email.trim().toLowerCase(),
        initial_plan_id: planId || null,
        expires_in_hours: 168,
      });

      const link = `${getAppOrigin()}/invite/${result.raw_token}`;
      setCreatedLink(link);
      toast.success('Invitation created! Share the unique link or let email delivery handle it.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create invitation');
    }
  };

  const copyLink = async () => {
    if (!createdLink) return;
    await navigator.clipboard.writeText(createdLink);
    setCopied(true);
    toast.success('Invitation link copied to clipboard');
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <Dialog open={open} onOpenChange={resetAndClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="h-5 w-5 text-primary" />
            Invite a new client
          </DialogTitle>
          <DialogDescription>
            Creates a single-use, 7-day hashed invitation token and queues a branded email invite.
          </DialogDescription>
        </DialogHeader>

        {createdLink ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-800 dark:text-emerald-300">
              <p className="font-semibold">Invitation ready for {name}</p>
              <p className="mt-1 text-xs opacity-90">
                Save or share this link now. For security, the raw token is never stored in plain
                text after creation (you can always resend to generate a new link).
              </p>
            </div>
            <div className="space-y-1.5">
              <Label>Unique invitation link</Label>
              <div className="flex gap-2">
                <Input value={createdLink} readOnly className="font-mono text-xs" />
                <Button type="button" onClick={copyLink} className="shrink-0">
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Copied' : 'Copy'}
                </Button>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => resetAndClose(false)}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="invite-name">Client full name</Label>
              <Input
                id="invite-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Jordan Lee"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-email">Client email</Label>
              <Input
                id="invite-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jordan@example.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-plan">Initial workout plan (optional)</Label>
              <NativeSelect
                id="invite-plan"
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
              >
                <option value="">Assign later</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => resetAndClose(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                <Mail className="h-4 w-4" />
                {submitting ? 'Creating invite...' : 'Create & Send Invite'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function InviteLinkCopyBanner({
  link,
  onDismiss,
}: {
  link: string;
  onDismiss: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    toast.success('New invitation link copied');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mb-4 flex flex-col gap-2 rounded-2xl border border-primary/30 bg-primary-soft/70 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <Link2 className="h-4 w-4 text-primary" /> Fresh invitation link generated
        </p>
        <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">{link}</p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button size="sm" onClick={handleCopy}>
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy link'}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}
