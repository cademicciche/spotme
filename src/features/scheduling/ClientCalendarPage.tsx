import { useEffect, useMemo, useState } from 'react';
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
import {
  formatDateTimeInTz,
  generateBookableSlots,
  type BookableSlot,
} from '@/lib/timezone';
import {
  useAppointmentsStore,
  useTrainerAvailabilityStore,
  useTrainerClientsStore,
  useWorkoutSessionsStore,
  type BusyAppointmentWindow,
} from '@/stores';
import type {
  Appointment,
  AvailabilityException,
  TrainerAvailability,
} from '@/types/database';
import { addDays, format } from 'date-fns';
import { toast } from 'sonner';

const EMPTY_IDS: string[] = [];
const EMPTY_AVAIL: TrainerAvailability[] = [];
const EMPTY_EXC: AvailabilityException[] = [];
const EMPTY_BUSY: BusyAppointmentWindow[] = [];

const DEFAULT_BOOKING_SETTINGS = {
  default_duration_minutes: 60,
  buffer_minutes: 15,
  min_notice_hours: 12,
  max_advance_days: 30,
};

export function ClientCalendarPage() {
  const { profile } = useAuth();
  const tz = profile?.timezone ?? 'America/New_York';
  const clientId = profile?.id ?? null;

  const [view, setView] = useState<CalendarViewMode>('week');
  const [anchorDate, setAnchorDate] = useState(new Date());
  const [initialLoading, setInitialLoading] = useState(true);

  // Booking drawer/dialog
  const [bookOpen, setBookOpen] = useState(false);
  const [selectedTrainerId, setSelectedTrainerId] = useState('');
  const [selectedDateStr, setSelectedDateStr] = useState(
    format(addDays(new Date(), 1), 'yyyy-MM-dd')
  );
  const [selectedSlot, setSelectedSlot] = useState<BookableSlot | null>(null);
  const [bookingNotes, setBookingNotes] = useState('');

  // Manage existing appointment modal
  const [activeApptId, setActiveApptId] = useState<string | null>(null);
  const [reschedMode, setReschedMode] = useState(false);
  const [reschedDateStr, setReschedDateStr] = useState(
    format(addDays(new Date(), 2), 'yyyy-MM-dd')
  );
  const [reschedSlot, setReschedSlot] = useState<BookableSlot | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Zustand store selectors
  const apptQueryKey = clientId ? `client:${clientId}` : '';
  const apptIds = useAppointmentsStore((s) =>
    apptQueryKey ? (s.idsByQueryKey[apptQueryKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const apptsById = useAppointmentsStore((s) => s.byId);
  const apptSaving = useAppointmentsStore((s) => s.saving);
  const busyLoading = useAppointmentsStore((s) => s.busyLoading);
  const fetchAppointmentsByClient = useAppointmentsStore((s) => s.fetchByClient);
  const fetchTrainerBusySlots = useAppointmentsStore((s) => s.fetchTrainerBusySlots);
  const bookAppointment = useAppointmentsStore((s) => s.bookAppointment);
  const rescheduleAppointment = useAppointmentsStore((s) => s.rescheduleAppointment);
  const cancelAppointment = useAppointmentsStore((s) => s.cancelAppointment);

  const workoutQueryKey = clientId ? `client-calendar:${clientId}` : '';
  const workoutIds = useWorkoutSessionsStore((s) =>
    workoutQueryKey ? (s.idsByQueryKey[workoutQueryKey] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const sessionsById = useWorkoutSessionsStore((s) => s.byId);
  const fetchSessionsByClient = useWorkoutSessionsStore((s) => s.fetchByClient);

  const trainerRelIds = useTrainerClientsStore((s) =>
    clientId ? (s.idsByClientId[clientId] ?? EMPTY_IDS) : EMPTY_IDS
  );
  const trainerRelsById = useTrainerClientsStore((s) => s.byId);
  const fetchTrainersByClient = useTrainerClientsStore((s) => s.fetchByClient);

  const availLoading = useTrainerAvailabilityStore((s) => s.loading);
  const fetchAllForTrainer = useTrainerAvailabilityStore((s) => s.fetchAllForTrainer);

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    Promise.all([
      fetchAppointmentsByClient(clientId),
      fetchSessionsByClient(clientId, {
        queryKey: `client-calendar:${clientId}`,
        scheduledOnly: true,
        limit: 60,
      }),
      fetchTrainersByClient(clientId),
    ])
      .catch(() => {})
      .finally(() => {
        if (active) setInitialLoading(false);
      });
    return () => {
      active = false;
    };
  }, [clientId, fetchAppointmentsByClient, fetchSessionsByClient, fetchTrainersByClient]);

  const appointments = useMemo(
    () => apptIds.map((id) => apptsById[id]).filter((a) => Boolean(a)),
    [apptIds, apptsById]
  );

  const workouts = useMemo(
    () => workoutIds.map((id) => sessionsById[id]).filter((w) => Boolean(w)),
    [workoutIds, sessionsById]
  );

  const trainers = useMemo(
    () =>
      trainerRelIds
        .map((id) => trainerRelsById[id])
        .filter((r) => Boolean(r) && r.status === 'active' && Boolean(r.trainer)),
    [trainerRelIds, trainerRelsById]
  );

  const activeAppt = activeApptId ? (apptsById[activeApptId] ?? null) : null;

  useEffect(() => {
    if (!selectedTrainerId && trainers.length > 0) {
      setSelectedTrainerId(trainers[0].trainer_id);
    }
  }, [trainers, selectedTrainerId]);

  const activeTrainerForSlots = reschedMode && activeAppt ? activeAppt.trainer_id : selectedTrainerId;

  const trainerAvailability = useTrainerAvailabilityStore((s) =>
    activeTrainerForSlots ? (s.availabilityByTrainerId[activeTrainerForSlots] ?? EMPTY_AVAIL) : EMPTY_AVAIL
  );
  const trainerExceptions = useTrainerAvailabilityStore((s) =>
    activeTrainerForSlots ? (s.exceptionsByTrainerId[activeTrainerForSlots] ?? EMPTY_EXC) : EMPTY_EXC
  );
  const trainerSettings = useTrainerAvailabilityStore((s) =>
    activeTrainerForSlots ? (s.bookingSettingsByTrainerId[activeTrainerForSlots] ?? null) : null
  );
  const trainerBusy = useAppointmentsStore((s) =>
    activeTrainerForSlots ? (s.busyByTrainerId[activeTrainerForSlots] ?? EMPTY_BUSY) : EMPTY_BUSY
  );

  useEffect(() => {
    if (!activeTrainerForSlots || (!bookOpen && !reschedMode)) return;
    fetchAllForTrainer(activeTrainerForSlots, { activeAvailabilityOnly: true }).catch(() => {});
    fetchTrainerBusySlots(activeTrainerForSlots).catch(() => {});
  }, [activeTrainerForSlots, bookOpen, reschedMode, fetchAllForTrainer, fetchTrainerBusySlots]);

  const activeTrainerTz =
    trainers.find((t) => t.trainer_id === activeTrainerForSlots)?.trainer?.timezone ??
    'America/New_York';

  const availableSlots = useMemo(() => {
    if (!activeTrainerForSlots) return [];
    return generateBookableSlots({
      dateStr: reschedMode ? reschedDateStr : selectedDateStr,
      trainerTimezone: activeTrainerTz,
      viewerTimezone: tz,
      availability: trainerAvailability,
      exceptions: trainerExceptions,
      existingAppointments: trainerBusy,
      settings: trainerSettings ?? DEFAULT_BOOKING_SETTINGS,
    });
  }, [
    activeTrainerForSlots,
    trainerAvailability,
    trainerExceptions,
    trainerBusy,
    trainerSettings,
    reschedMode,
    reschedDateStr,
    selectedDateStr,
    activeTrainerTz,
    tz,
  ]);

  const calendarEvents = useMemo<CalendarEventItem[]>(() => {
    const appts = appointments.map((a) => appointmentToCalendarEvent(a, tz, 'client'));
    const workoutEvents: CalendarEventItem[] = workouts
      .filter((w) => Boolean(w.scheduled_date))
      .map((w) => ({
        id: `wo-${w.id}`,
        kind: 'workout',
        title: w.title,
        subtitle: `Workout • ${w.status.replace('_', ' ')}`,
        dateKey: w.scheduled_date!,
        status: w.status,
      }));
    return [...appts, ...workoutEvents];
  }, [appointments, workouts, tz]);

  const handleBook = async () => {
    if (!selectedSlot || !selectedTrainerId || !clientId) return;
    try {
      await bookAppointment({
        trainer_id: selectedTrainerId,
        client_id: clientId,
        starts_at: selectedSlot.startsAtUtc,
        ends_at: selectedSlot.endsAtUtc,
        title: 'Training Session',
        shared_notes: bookingNotes,
        refreshScope: 'client',
      });
      setBookOpen(false);
      setSelectedSlot(null);
      setBookingNotes('');
      toast.success('Session booked! Your trainer has been notified.');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Slot is no longer available');
    }
  };

  const handleReschedule = async () => {
    if (!activeAppt || !reschedSlot) return;
    try {
      await rescheduleAppointment({
        appointment_id: activeAppt.id,
        new_starts_at: reschedSlot.startsAtUtc,
        new_ends_at: reschedSlot.endsAtUtc,
      });
      setActiveApptId(null);
      setReschedMode(false);
      setReschedSlot(null);
      toast.success('Session rescheduled!');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not reschedule');
    }
  };

  const handleCancel = async () => {
    if (!activeAppt) return;
    try {
      await cancelAppointment({
        appointment_id: activeAppt.id,
        reason: cancelReason,
      });
      setActiveApptId(null);
      setCancelReason('');
      toast.success('Appointment cancelled');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Cancellation failed');
    }
  };

  const hasTrainer = trainers.length > 0;
  const slotsLoading = availLoading || busyLoading;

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

      {initialLoading && appointments.length === 0 && workouts.length === 0 ? (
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
              setActiveApptId((ev.raw as Appointment).id);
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
            {trainers.length > 1 && (
              <div className="space-y-1.5">
                <Label>Trainer</Label>
                <NativeSelect
                  value={selectedTrainerId}
                  onChange={(e) => {
                    setSelectedTrainerId(e.target.value);
                    setSelectedSlot(null);
                  }}
                >
                  {trainers.map((t) => (
                    <option key={t.trainer_id} value={t.trainer_id}>
                      {t.trainer!.full_name}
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
              {slotsLoading && availableSlots.length === 0 ? (
                <Skeleton className="h-24" />
              ) : availableSlots.length === 0 ? (
                <EmptyState
                  icon={<Clock className="h-5 w-5" />}
                  title="No open slots on this date"
                  description="Try picking another day within your trainer's weekly hours."
                  className="py-6"
                />
              ) : (
                <div className="grid grid-cols-3 gap-2 mobile:grid-cols-2 mobile:gap-2.5">
                  {availableSlots.map((slot) => {
                    const active = selectedSlot?.startsAtUtc === slot.startsAtUtc;
                    return (
                      <button
                        key={slot.startsAtUtc}
                        type="button"
                        onClick={() => setSelectedSlot(slot)}
                        className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-all cursor-pointer mobile:min-h-12 mobile:rounded-xl mobile:text-sm mobile:active:scale-[0.98] ${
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
              disabled={!selectedSlot || apptSaving}
              onClick={handleBook}
            >
              {apptSaving ? 'Booking...' : 'Confirm Booking'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Appointment Detail / Reschedule / Cancel Dialog */}
      <Dialog
        open={Boolean(activeAppt)}
        onOpenChange={(o) => {
          if (!o) {
            setActiveApptId(null);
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
                        onClick={handleCancel}
                        disabled={apptSaving}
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
                    <div className="grid grid-cols-3 gap-2 mobile:grid-cols-2 mobile:gap-2.5">
                      {availableSlots.map((slot) => (
                        <button
                          key={slot.startsAtUtc}
                          type="button"
                          onClick={() => setReschedSlot(slot)}
                          className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-all cursor-pointer mobile:min-h-12 mobile:rounded-xl mobile:text-sm mobile:active:scale-[0.98] ${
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
                        disabled={!reschedSlot || apptSaving}
                        onClick={handleReschedule}
                      >
                        {apptSaving ? 'Updating...' : 'Confirm Reschedule'}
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
