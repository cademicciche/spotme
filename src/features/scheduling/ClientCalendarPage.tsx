import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, Clock, Video, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState, PageHeader, Skeleton } from '@/components/ui/feedback';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { useAuth } from '@/features/auth/AuthContext';
import {
  appointmentToCalendarEvent,
  CalendarGrid,
  type CalendarEventItem,
  type CalendarViewMode,
} from '@/features/scheduling/CalendarGrid';
import { supabase } from '@/lib/supabase';
import {
  formatDateTimeInTz,
  generateBookableSlots,
  type BookableSlot,
} from '@/lib/timezone';
import type {
  Appointment,
  AvailabilityException,
  TrainerAvailability,
  TrainerBookingSettings,
  WorkoutSession,
} from '@/types/database';
import { addDays, format } from 'date-fns';
import { toast } from 'sonner';

export function ClientCalendarPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const tz = profile?.timezone ?? 'America/New_York';

  const [view, setView] = useState<CalendarViewMode>('week');
  const [anchorDate, setAnchorDate] = useState(new Date());

  // Booking drawer/dialog
  const [bookOpen, setBookOpen] = useState(false);
  const [selectedTrainerId, setSelectedTrainerId] = useState('');
  const [selectedDateStr, setSelectedDateStr] = useState(
    format(addDays(new Date(), 1), 'yyyy-MM-dd')
  );
  const [selectedSlot, setSelectedSlot] = useState<BookableSlot | null>(null);
  const [bookingNotes, setBookingNotes] = useState('');

  // Manage existing appointment modal
  const [activeAppt, setActiveAppt] = useState<Appointment | null>(null);
  const [reschedMode, setReschedMode] = useState(false);
  const [reschedDateStr, setReschedDateStr] = useState(
    format(addDays(new Date(), 2), 'yyyy-MM-dd')
  );
  const [reschedSlot, setReschedSlot] = useState<BookableSlot | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const calendarQuery = useQuery({
    queryKey: ['client-calendar', profile?.id],
    enabled: Boolean(profile?.id),
    queryFn: async () => {
      const [apptsRes, workoutsRes, trainersRes] = await Promise.all([
        supabase
          .from('appointments')
          .select('*, trainer:profiles!appointments_trainer_id_fkey(id, full_name, email, avatar_url, timezone)')
          .eq('client_id', profile!.id)
          .order('starts_at', { ascending: true }),
        supabase
          .from('workout_sessions')
          .select('id, title, scheduled_date, status')
          .eq('client_id', profile!.id)
          .not('scheduled_date', 'is', null)
          .limit(60),
        supabase
          .from('trainer_clients')
          .select('trainer_id, trainer:profiles!trainer_clients_trainer_id_fkey(id, full_name, timezone)')
          .eq('client_id', profile!.id)
          .eq('status', 'active'),
      ]);

      return {
        appointments: (apptsRes.data ?? []) as Appointment[],
        workouts: (workoutsRes.data ?? []) as Pick<
          WorkoutSession,
          'id' | 'title' | 'scheduled_date' | 'status'
        >[],
        trainers: (trainersRes.data ?? []) as unknown as Array<{
          trainer_id: string;
          trainer: { id: string; full_name: string; timezone: string };
        }>,
      };
    },
  });

  useEffect(() => {
    const trainers = calendarQuery.data?.trainers ?? [];
    if (!selectedTrainerId && trainers.length > 0) {
      setSelectedTrainerId(trainers[0].trainer_id);
    }
  }, [calendarQuery.data?.trainers, selectedTrainerId]);

  const activeTrainerForSlots = reschedMode && activeAppt ? activeAppt.trainer_id : selectedTrainerId;

  const trainerSlotsQuery = useQuery({
    queryKey: ['trainer-availability-for-client', activeTrainerForSlots],
    enabled: Boolean(activeTrainerForSlots) && (bookOpen || reschedMode),
    queryFn: async () => {
      const [availRes, excRes, settingsRes, busyRes] = await Promise.all([
        supabase
          .from('trainer_availability')
          .select('*')
          .eq('trainer_id', activeTrainerForSlots)
          .eq('is_active', true),
        supabase
          .from('availability_exceptions')
          .select('*')
          .eq('trainer_id', activeTrainerForSlots),
        supabase
          .from('trainer_booking_settings')
          .select('*')
          .eq('trainer_id', activeTrainerForSlots)
          .maybeSingle(),
        supabase
          .from('appointments')
          .select('starts_at, ends_at, status')
          .eq('trainer_id', activeTrainerForSlots)
          .neq('status', 'cancelled')
          .gte('ends_at', new Date().toISOString()),
      ]);
      return {
        availability: (availRes.data ?? []) as TrainerAvailability[],
        exceptions: (excRes.data ?? []) as AvailabilityException[],
        settings:
          (settingsRes.data as TrainerBookingSettings | null) ?? {
            default_duration_minutes: 60,
            buffer_minutes: 15,
            min_notice_hours: 12,
            max_advance_days: 30,
          },
        busy: (busyRes.data ?? []) as Pick<Appointment, 'starts_at' | 'ends_at' | 'status'>[],
      };
    },
  });

  const activeTrainerTz =
    calendarQuery.data?.trainers.find((t) => t.trainer_id === activeTrainerForSlots)?.trainer
      .timezone ?? 'America/New_York';

  const availableSlots = useMemo(() => {
    if (!trainerSlotsQuery.data) return [];
    return generateBookableSlots({
      dateStr: reschedMode ? reschedDateStr : selectedDateStr,
      trainerTimezone: activeTrainerTz,
      viewerTimezone: tz,
      availability: trainerSlotsQuery.data.availability,
      exceptions: trainerSlotsQuery.data.exceptions,
      existingAppointments: trainerSlotsQuery.data.busy,
      settings: trainerSlotsQuery.data.settings,
    });
  }, [trainerSlotsQuery.data, reschedMode, reschedDateStr, selectedDateStr, activeTrainerTz, tz]);

  const calendarEvents = useMemo<CalendarEventItem[]>(() => {
    const appts = (calendarQuery.data?.appointments ?? []).map((a) =>
      appointmentToCalendarEvent(a, tz, 'client')
    );
    const workouts: CalendarEventItem[] = (calendarQuery.data?.workouts ?? [])
      .filter((w) => Boolean(w.scheduled_date))
      .map((w) => ({
        id: `wo-${w.id}`,
        kind: 'workout',
        title: w.title,
        subtitle: `Workout • ${w.status.replace('_', ' ')}`,
        dateKey: w.scheduled_date!,
        status: w.status,
      }));
    return [...appts, ...workouts];
  }, [calendarQuery.data, tz]);

  const bookMutation = useMutation({
    mutationFn: async () => {
      if (!selectedSlot || !selectedTrainerId) return;
      const { error } = await supabase.rpc('book_appointment', {
        p_trainer_id: selectedTrainerId,
        p_client_id: profile!.id,
        p_starts_at: selectedSlot.startsAtUtc,
        p_ends_at: selectedSlot.endsAtUtc,
        p_title: 'Training Session',
        p_shared_notes: bookingNotes.trim(),
      });
      if (error) throw error;
      supabase.functions.invoke('send-transactional-email').catch(() => {});
    },
    onSuccess: () => {
      setBookOpen(false);
      setSelectedSlot(null);
      setBookingNotes('');
      queryClient.invalidateQueries({ queryKey: ['client-calendar'] });
      queryClient.invalidateQueries({ queryKey: ['client-home'] });
      toast.success('Session booked! Your trainer has been notified.');
    },
    onError: (e) => {
      queryClient.invalidateQueries({ queryKey: ['trainer-availability-for-client'] });
      toast.error(e instanceof Error ? e.message : 'Slot is no longer available');
    },
  });

  const rescheduleMutation = useMutation({
    mutationFn: async () => {
      if (!activeAppt || !reschedSlot) return;
      const { error } = await supabase.rpc('reschedule_appointment', {
        p_appointment_id: activeAppt.id,
        p_new_starts_at: reschedSlot.startsAtUtc,
        p_new_ends_at: reschedSlot.endsAtUtc,
      });
      if (error) throw error;
      supabase.functions.invoke('send-transactional-email').catch(() => {});
    },
    onSuccess: () => {
      setActiveAppt(null);
      setReschedMode(false);
      setReschedSlot(null);
      queryClient.invalidateQueries({ queryKey: ['client-calendar'] });
      toast.success('Session rescheduled!');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not reschedule'),
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      if (!activeAppt) return;
      const { error } = await supabase.rpc('cancel_appointment', {
        p_appointment_id: activeAppt.id,
        p_reason: cancelReason.trim(),
      });
      if (error) throw error;
      supabase.functions.invoke('send-transactional-email').catch(() => {});
    },
    onSuccess: () => {
      setActiveAppt(null);
      setCancelReason('');
      queryClient.invalidateQueries({ queryKey: ['client-calendar'] });
      queryClient.invalidateQueries({ queryKey: ['client-home'] });
      toast.success('Appointment cancelled');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Cancellation failed'),
  });

  const hasTrainer = (calendarQuery.data?.trainers ?? []).length > 0;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Calendar"
        description={`Your workouts and coaching sessions (${tz}).`}
        actions={
          hasTrainer ? (
            <Button onClick={() => setBookOpen(true)}>
              <CalendarPlus className="h-4 w-4" /> Book Session
            </Button>
          ) : undefined
        }
      />

      {calendarQuery.isLoading ? (
        <Skeleton className="h-[420px]" />
      ) : (
        <CalendarGrid
          view={view}
          onViewChange={setView}
          anchorDate={anchorDate}
          onAnchorChange={setAnchorDate}
          timezone={tz}
          events={calendarEvents}
          onSelectEvent={(ev) => {
            if (ev.kind === 'appointment' && ev.raw) {
              setActiveAppt(ev.raw as Appointment);
              setReschedMode(false);
              setReschedSlot(null);
            }
          }}
        />
      )}

      {/* Book Available Slot Dialog */}
      <Dialog open={bookOpen} onOpenChange={setBookOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Book an Available Slot</DialogTitle>
            <DialogDescription>
              Times shown in your time zone ({tz}). Concurrency-safe booking ensures no double
              bookings.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {(calendarQuery.data?.trainers ?? []).length > 1 && (
              <div className="space-y-1.5">
                <Label>Trainer</Label>
                <NativeSelect
                  value={selectedTrainerId}
                  onChange={(e) => {
                    setSelectedTrainerId(e.target.value);
                    setSelectedSlot(null);
                  }}
                >
                  {calendarQuery.data!.trainers.map((t) => (
                    <option key={t.trainer_id} value={t.trainer_id}>
                      {t.trainer.full_name}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="slot-date">Choose date</Label>
              <Input
                id="slot-date"
                type="date"
                min={format(new Date(), 'yyyy-MM-dd')}
                value={selectedDateStr}
                onChange={(e) => {
                  setSelectedDateStr(e.target.value);
                  setSelectedSlot(null);
                }}
              />
            </div>

            <div className="space-y-2">
              <Label>Available times</Label>
              {trainerSlotsQuery.isLoading ? (
                <Skeleton className="h-24" />
              ) : availableSlots.length === 0 ? (
                <EmptyState
                  icon={<Clock className="h-5 w-5" />}
                  title="No open slots on this date"
                  description="Try picking another day within your trainer's weekly hours."
                  className="py-6"
                />
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {availableSlots.map((slot) => {
                    const active = selectedSlot?.startsAtUtc === slot.startsAtUtc;
                    return (
                      <button
                        key={slot.startsAtUtc}
                        type="button"
                        onClick={() => setSelectedSlot(slot)}
                        className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                          active
                            ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                            : 'border-layer-line bg-layer text-foreground hover:border-primary hover:bg-layer-hover'
                        }`}
                      >
                        {slot.localLabel}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="client-bk-notes">Notes for trainer (optional)</Label>
              <Textarea
                id="client-bk-notes"
                value={bookingNotes}
                onChange={(e) => setBookingNotes(e.target.value)}
                placeholder="Anything you want to focus on during this session?"
                className="min-h-[64px]"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setBookOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={!selectedSlot || bookMutation.isPending}
              onClick={() => bookMutation.mutate()}
            >
              {bookMutation.isPending ? 'Booking...' : 'Confirm Booking'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Appointment Detail / Reschedule / Cancel Dialog */}
      <Dialog
        open={Boolean(activeAppt)}
        onOpenChange={(o) => {
          if (!o) {
            setActiveAppt(null);
            setReschedMode(false);
          }
        }}
      >
        <DialogContent>
          {activeAppt && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <DialogTitle>{activeAppt.title}</DialogTitle>
                  <Badge
                    variant={
                      activeAppt.status === 'scheduled'
                        ? 'default'
                        : activeAppt.status === 'completed'
                          ? 'success'
                          : 'destructive'
                    }
                  >
                    {activeAppt.status.replace('_', ' ')}
                  </Badge>
                </div>
                <DialogDescription>
                  With {activeAppt.trainer?.full_name} •{' '}
                  {formatDateTimeInTz(activeAppt.starts_at, tz)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {(activeAppt.location || activeAppt.meeting_url || activeAppt.shared_notes) && (
                  <div className="rounded-xl bg-muted/60 p-3 text-xs space-y-1">
                    {activeAppt.location && <p>Location: {activeAppt.location}</p>}
                    {activeAppt.meeting_url && (
                      <a
                        href={activeAppt.meeting_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        <Video className="h-3.5 w-3.5" /> Open virtual session link
                      </a>
                    )}
                    {activeAppt.shared_notes && <p>Notes: {activeAppt.shared_notes}</p>}
                  </div>
                )}

                {activeAppt.status === 'scheduled' && !reschedMode && (
                  <div className="space-y-3">
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={() => setReschedMode(true)}
                    >
                      <Clock className="h-4 w-4" /> Reschedule to another slot
                    </Button>
                    <div className="flex gap-2">
                      <Input
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Optional cancellation note..."
                      />
                      <Button
                        variant="destructive"
                        onClick={() => cancelMutation.mutate()}
                        disabled={cancelMutation.isPending}
                      >
                        <XCircle className="h-4 w-4" /> Cancel
                      </Button>
                    </div>
                  </div>
                )}

                {activeAppt.status === 'scheduled' && reschedMode && (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label>Select new date</Label>
                      <Input
                        type="date"
                        min={format(new Date(), 'yyyy-MM-dd')}
                        value={reschedDateStr}
                        onChange={(e) => {
                          setReschedDateStr(e.target.value);
                          setReschedSlot(null);
                        }}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {availableSlots.map((slot) => (
                        <button
                          key={slot.startsAtUtc}
                          type="button"
                          onClick={() => setReschedSlot(slot)}
                          className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                            reschedSlot?.startsAtUtc === slot.startsAtUtc
                              ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                              : 'border-layer-line bg-layer text-foreground hover:border-primary hover:bg-layer-hover'
                          }`}
                        >
                          {slot.localLabel}
                        </button>
                      ))}
                    </div>
                    {availableSlots.length === 0 && (
                      <p className="text-xs text-muted-foreground">
                        No open slots on {reschedDateStr}. Choose another date.
                      </p>
                    )}
                    <div className="flex gap-2">
                      <Button variant="outline" onClick={() => setReschedMode(false)}>
                        Back
                      </Button>
                      <Button
                        className="flex-1"
                        disabled={!reschedSlot || rescheduleMutation.isPending}
                        onClick={() => rescheduleMutation.mutate()}
                      >
                        {rescheduleMutation.isPending ? 'Updating...' : 'Confirm Reschedule'}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
