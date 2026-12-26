import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fromZonedTime } from 'date-fns-tz';
import {
  CalendarPlus,
  Clock,
  Lock,
  Plus,
  Save,
  Trash2,
  Video,
  XCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { PageHeader, Skeleton } from '@/components/ui/feedback';
import { Input, Label, NativeSelect, Textarea } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs-switch';
import { useAuth } from '@/features/auth/AuthContext';
import {
  appointmentToCalendarEvent,
  CalendarGrid,
  type CalendarEventItem,
  type CalendarViewMode,
} from '@/features/scheduling/CalendarGrid';
import { supabase } from '@/lib/supabase';
import { formatDateTimeInTz } from '@/lib/timezone';
import { WEEKDAY_NAMES } from '@/lib/utils';
import type {
  Appointment,
  AppointmentStatus,
  AvailabilityException,
  RecurrenceRule,
  TrainerAvailability,
  TrainerBookingSettings,
  WorkoutSession,
} from '@/types/database';
import { format } from 'date-fns';
import { toast } from 'sonner';

export function TrainerCalendarPage() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const preselectedClientId = searchParams.get('clientId') ?? '';

  const tz = profile?.timezone ?? 'America/New_York';
  const [view, setView] = useState<CalendarViewMode>('week');
  const [anchorDate, setAnchorDate] = useState(new Date());

  // Book modal
  const [bookOpen, setBookOpen] = useState(Boolean(preselectedClientId));
  const [bookClientId, setBookClientId] = useState(preselectedClientId);
  const [bookTitle, setBookTitle] = useState('1-on-1 Training Session');
  const [bookDate, setBookDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [bookTime, setBookTime] = useState('09:00');
  const [bookDurationMin, setBookDurationMin] = useState(60);
  const [bookLocation, setBookLocation] = useState('');
  const [bookMeetingUrl, setBookMeetingUrl] = useState('');
  const [bookSharedNotes, setBookSharedNotes] = useState('');
  const [bookRecurrence, setBookRecurrence] = useState<'' | RecurrenceRule>('');
  const [bookRecurrenceCount, setBookRecurrenceCount] = useState(4);

  // Selected appointment modal
  const [selectedAppt, setSelectedAppt] = useState<Appointment | null>(null);
  const [privateApptNote, setPrivateApptNote] = useState('');
  const [reschedDate, setReschedDate] = useState('');
  const [reschedTime, setReschedTime] = useState('');
  const [cancelReason, setCancelReason] = useState('');

  // New availability slot form
  const [newDow, setNewDow] = useState(1);
  const [newStart, setNewStart] = useState('08:00');
  const [newEnd, setNewEnd] = useState('17:00');

  // New exception form
  const [excDate, setExcDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [excUnavailable, setExcUnavailable] = useState(true);
  const [excStart, setExcStart] = useState('10:00');
  const [excEnd, setExcEnd] = useState('14:00');
  const [excReason, setExcReason] = useState('');

  // Settings form
  const [settingsForm, setSettingsForm] = useState({
    default_duration_minutes: 60,
    buffer_minutes: 15,
    min_notice_hours: 12,
    max_advance_days: 30,
    cancellation_window_hours: 12,
    default_location: '',
    default_meeting_url: '',
  });

  const dataQuery = useQuery({
    queryKey: ['trainer-scheduling', profile?.id],
    enabled: Boolean(profile?.id),
    queryFn: async () => {
      const [apptsRes, workoutsRes, availRes, excRes, settingsRes, clientsRes] = await Promise.all([
        supabase
          .from('appointments')
          .select('*, client:profiles!appointments_client_id_fkey(id, full_name, email, avatar_url, timezone)')
          .eq('trainer_id', profile!.id)
          .order('starts_at', { ascending: true }),
        supabase
          .from('workout_sessions')
          .select('id, title, scheduled_date, status, client:profiles!workout_sessions_client_id_fkey(id, full_name)')
          .eq('trainer_id', profile!.id)
          .not('scheduled_date', 'is', null)
          .limit(100),
        supabase
          .from('trainer_availability')
          .select('*')
          .eq('trainer_id', profile!.id)
          .order('day_of_week')
          .order('start_time'),
        supabase
          .from('availability_exceptions')
          .select('*')
          .eq('trainer_id', profile!.id)
          .order('exception_date', { ascending: true }),
        supabase
          .from('trainer_booking_settings')
          .select('*')
          .eq('trainer_id', profile!.id)
          .maybeSingle(),
        supabase
          .from('trainer_clients')
          .select('client_id, client:profiles!trainer_clients_client_id_fkey(id, full_name, email)')
          .eq('trainer_id', profile!.id)
          .eq('status', 'active'),
      ]);

      return {
        appointments: (apptsRes.data ?? []) as Appointment[],
        workouts: (workoutsRes.data ?? []) as unknown as Array<
          Pick<WorkoutSession, 'id' | 'title' | 'scheduled_date' | 'status'> & {
            client?: { id: string; full_name: string };
          }
        >,
        availability: (availRes.data ?? []) as TrainerAvailability[],
        exceptions: (excRes.data ?? []) as AvailabilityException[],
        settings: (settingsRes.data as TrainerBookingSettings | null) ?? null,
        clients: (clientsRes.data ?? []) as unknown as Array<{
          client_id: string;
          client: { id: string; full_name: string; email: string };
        }>,
      };
    },
  });

  useEffect(() => {
    const s = dataQuery.data?.settings;
    if (!s) return;
    setSettingsForm({
      default_duration_minutes: s.default_duration_minutes,
      buffer_minutes: s.buffer_minutes,
      min_notice_hours: s.min_notice_hours,
      max_advance_days: s.max_advance_days,
      cancellation_window_hours: s.cancellation_window_hours,
      default_location: s.default_location,
      default_meeting_url: s.default_meeting_url,
    });
    setBookDurationMin(s.default_duration_minutes);
  }, [dataQuery.data?.settings]);

  // Load private appointment note when an appointment is opened
  useEffect(() => {
    if (!selectedAppt || !profile) return;
    setPrivateApptNote('');
    setCancelReason('');
    setReschedDate(format(new Date(selectedAppt.starts_at), 'yyyy-MM-dd'));
    setReschedTime(format(new Date(selectedAppt.starts_at), 'HH:mm'));
    supabase
      .from('appointment_private_notes')
      .select('notes')
      .eq('appointment_id', selectedAppt.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.notes) setPrivateApptNote(data.notes);
      });
  }, [selectedAppt, profile]);

  const calendarEvents = useMemo<CalendarEventItem[]>(() => {
    const appts = (dataQuery.data?.appointments ?? []).map((a) =>
      appointmentToCalendarEvent(a, tz, 'trainer')
    );
    const workouts: CalendarEventItem[] = (dataQuery.data?.workouts ?? [])
      .filter((w) => Boolean(w.scheduled_date))
      .map((w) => ({
        id: `wo-${w.id}`,
        kind: 'workout',
        title: w.client?.full_name ? `${w.client.full_name}: ${w.title}` : w.title,
        subtitle: `Workout • ${w.status.replace('_', ' ')}`,
        dateKey: w.scheduled_date!,
        status: w.status,
      }));
    return [...appts, ...workouts];
  }, [dataQuery.data, tz]);

  const bookMutation = useMutation({
    mutationFn: async () => {
      const startUtc = fromZonedTime(`${bookDate}T${bookTime}:00`, tz);
      const endUtc = new Date(startUtc.getTime() + bookDurationMin * 60_000);
      const { error } = await supabase.rpc('book_appointment', {
        p_trainer_id: profile!.id,
        p_client_id: bookClientId,
        p_starts_at: startUtc.toISOString(),
        p_ends_at: endUtc.toISOString(),
        p_title: bookTitle.trim() || 'Training Session',
        p_location: bookLocation.trim(),
        p_meeting_url: bookMeetingUrl.trim(),
        p_shared_notes: bookSharedNotes.trim(),
        p_recurrence_rule: bookRecurrence || null,
        p_recurrence_count: bookRecurrence ? bookRecurrenceCount : 1,
      });
      if (error) throw error;
      supabase.functions.invoke('send-transactional-email').catch(() => {});
    },
    onSuccess: () => {
      setBookOpen(false);
      queryClient.invalidateQueries({ queryKey: ['trainer-scheduling'] });
      toast.success('Session booked!');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Booking conflict or error'),
  });

  const rescheduleMutation = useMutation({
    mutationFn: async () => {
      if (!selectedAppt) return;
      const origDurMs =
        new Date(selectedAppt.ends_at).getTime() - new Date(selectedAppt.starts_at).getTime();
      const newStart = fromZonedTime(`${reschedDate}T${reschedTime}:00`, tz);
      const newEnd = new Date(newStart.getTime() + origDurMs);
      const { error } = await supabase.rpc('reschedule_appointment', {
        p_appointment_id: selectedAppt.id,
        p_new_starts_at: newStart.toISOString(),
        p_new_ends_at: newEnd.toISOString(),
      });
      if (error) throw error;
      supabase.functions.invoke('send-transactional-email').catch(() => {});
    },
    onSuccess: () => {
      setSelectedAppt(null);
      queryClient.invalidateQueries({ queryKey: ['trainer-scheduling'] });
      toast.success('Appointment rescheduled');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not reschedule'),
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      if (!selectedAppt) return;
      const { error } = await supabase.rpc('cancel_appointment', {
        p_appointment_id: selectedAppt.id,
        p_reason: cancelReason.trim(),
      });
      if (error) throw error;
      supabase.functions.invoke('send-transactional-email').catch(() => {});
    },
    onSuccess: () => {
      setSelectedAppt(null);
      queryClient.invalidateQueries({ queryKey: ['trainer-scheduling'] });
      toast.success('Appointment cancelled');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Could not cancel'),
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: AppointmentStatus }) => {
      const { error } = await supabase.from('appointments').update({ status }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      setSelectedAppt(null);
      queryClient.invalidateQueries({ queryKey: ['trainer-scheduling'] });
      toast.success('Attendance status updated');
    },
  });

  const savePrivateNoteMutation = useMutation({
    mutationFn: async () => {
      if (!selectedAppt || !profile) return;
      const { error } = await supabase.from('appointment_private_notes').upsert({
        appointment_id: selectedAppt.id,
        trainer_id: profile.id,
        notes: privateApptNote,
      });
      if (error) throw error;
    },
    onSuccess: () => toast.success('Private trainer note saved'),
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to save private note'),
  });

  const addAvailabilityMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('trainer_availability').insert({
        trainer_id: profile!.id,
        day_of_week: newDow,
        start_time: newStart,
        end_time: newEnd,
        is_active: true,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trainer-scheduling'] });
      toast.success('Availability window added');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Invalid time window'),
  });

  const deleteAvailabilityMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('trainer_availability').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['trainer-scheduling'] }),
  });

  const addExceptionMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('availability_exceptions').insert({
        trainer_id: profile!.id,
        exception_date: excDate,
        is_unavailable: excUnavailable,
        start_time: excUnavailable ? null : excStart,
        end_time: excUnavailable ? null : excEnd,
        reason: excReason.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setExcReason('');
      queryClient.invalidateQueries({ queryKey: ['trainer-scheduling'] });
      toast.success('Date exception saved');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to add exception'),
  });

  const deleteExceptionMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('availability_exceptions').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['trainer-scheduling'] }),
  });

  const saveSettingsMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('trainer_booking_settings').upsert({
        trainer_id: profile!.id,
        ...settingsForm,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['trainer-scheduling'] });
      toast.success('Booking rules updated');
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to save rules'),
  });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Calendar & Availability"
        description={`Displayed in ${tz}. Overlapping bookings are blocked atomically in PostgreSQL.`}
        actions={
          <Button onClick={() => setBookOpen(true)}>
            <CalendarPlus className="h-4 w-4" /> Book Session
          </Button>
        }
      />

      <Tabs defaultValue="calendar">
        <TabsList>
          <TabsTrigger value="calendar">Schedule</TabsTrigger>
          <TabsTrigger value="availability">Availability &amp; Rules</TabsTrigger>
        </TabsList>

        <TabsContent value="calendar">
          {dataQuery.isLoading ? (
            <Skeleton className="h-[460px]" />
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
                  setSelectedAppt(ev.raw as Appointment);
                }
              }}
              onSelectDate={(dateKey) => {
                setBookDate(dateKey);
              }}
            />
          )}
        </TabsContent>

        <TabsContent value="availability" className="grid gap-5 lg:grid-cols-2">
          {/* Recurring Weekly Windows */}
          <Card>
            <CardHeader>
              <CardTitle>Weekly Recurring Availability</CardTitle>
              <CardDescription>Local hours in {tz} when clients can self-book.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                {(dataQuery.data?.availability ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No weekly hours configured yet.</p>
                ) : (
                  dataQuery.data!.availability.map((slot) => (
                    <div
                      key={slot.id}
                      className="flex items-center justify-between rounded-xl border border-border px-3.5 py-2.5 text-sm"
                    >
                      <span className="font-semibold">
                        {WEEKDAY_NAMES[slot.day_of_week]} • {slot.start_time.slice(0, 5)} –{' '}
                        {slot.end_time.slice(0, 5)}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Remove availability window"
                        onClick={() => deleteAvailabilityMutation.mutate(slot.id)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addAvailabilityMutation.mutate();
                }}
                className="grid grid-cols-2 gap-2 border-t border-border pt-4 sm:grid-cols-4"
              >
                <NativeSelect
                  value={newDow}
                  onChange={(e) => setNewDow(Number(e.target.value))}
                  aria-label="Day of week"
                >
                  {WEEKDAY_NAMES.map((w, idx) => (
                    <option key={w} value={idx}>
                      {w}
                    </option>
                  ))}
                </NativeSelect>
                <Input
                  type="time"
                  value={newStart}
                  onChange={(e) => setNewStart(e.target.value)}
                />
                <Input type="time" value={newEnd} onChange={(e) => setNewEnd(e.target.value)} />
                <Button type="submit" disabled={addAvailabilityMutation.isPending}>
                  <Plus className="h-4 w-4" /> Add
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Time Off & Exceptions */}
          <Card>
            <CardHeader>
              <CardTitle>Time Off &amp; Date Exceptions</CardTitle>
              <CardDescription>Block specific dates or override hours for holidays.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                {(dataQuery.data?.exceptions ?? []).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No exceptions configured.</p>
                ) : (
                  dataQuery.data!.exceptions.map((exc) => (
                    <div
                      key={exc.id}
                      className="flex items-center justify-between rounded-xl border border-border px-3.5 py-2.5 text-sm"
                    >
                      <div>
                        <p className="font-semibold">
                          {exc.exception_date}{' '}
                          <Badge variant={exc.is_unavailable ? 'destructive' : 'default'}>
                            {exc.is_unavailable
                              ? 'Time Off'
                              : `${exc.start_time?.slice(0, 5)}–${exc.end_time?.slice(0, 5)}`}
                          </Badge>
                        </p>
                        {exc.reason && (
                          <p className="text-xs text-muted-foreground">{exc.reason}</p>
                        )}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Delete exception"
                        onClick={() => deleteExceptionMutation.mutate(exc.id)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    </div>
                  ))
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addExceptionMutation.mutate();
                }}
                className="space-y-3 border-t border-border pt-4"
              >
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    type="date"
                    required
                    value={excDate}
                    onChange={(e) => setExcDate(e.target.value)}
                  />
                  <NativeSelect
                    value={excUnavailable ? 'off' : 'custom'}
                    onChange={(e) => setExcUnavailable(e.target.value === 'off')}
                  >
                    <option value="off">Unavailable (All day)</option>
                    <option value="custom">Custom hours</option>
                  </NativeSelect>
                </div>
                {!excUnavailable && (
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="time"
                      value={excStart}
                      onChange={(e) => setExcStart(e.target.value)}
                    />
                    <Input
                      type="time"
                      value={excEnd}
                      onChange={(e) => setExcEnd(e.target.value)}
                    />
                  </div>
                )}
                <div className="flex gap-2">
                  <Input
                    value={excReason}
                    onChange={(e) => setExcReason(e.target.value)}
                    placeholder="Reason (e.g. Vacation, Seminar)"
                  />
                  <Button type="submit" disabled={addExceptionMutation.isPending}>
                    Save
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Booking Rules */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Booking Rules &amp; Defaults</CardTitle>
              <CardDescription>
                Enforced both in the slot picker and atomically inside PostgreSQL RPCs.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveSettingsMutation.mutate();
                }}
                className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
              >
                <div className="space-y-1.5">
                  <Label>Session duration (min)</Label>
                  <NativeSelect
                    value={settingsForm.default_duration_minutes}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        default_duration_minutes: Number(e.target.value),
                      })
                    }
                  >
                    {[30, 45, 60, 75, 90, 120].map((m) => (
                      <option key={m} value={m}>
                        {m} minutes
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="space-y-1.5">
                  <Label>Buffer between sessions (min)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={60}
                    value={settingsForm.buffer_minutes}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        buffer_minutes: Number(e.target.value) || 0,
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Min notice (hours)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={168}
                    value={settingsForm.min_notice_hours}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        min_notice_hours: Number(e.target.value) || 0,
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Cancel window (hours)</Label>
                  <Input
                    type="number"
                    min={0}
                    max={168}
                    value={settingsForm.cancellation_window_hours}
                    onChange={(e) =>
                      setSettingsForm({
                        ...settingsForm,
                        cancellation_window_hours: Number(e.target.value) || 0,
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Default gym / studio location</Label>
                  <Input
                    value={settingsForm.default_location}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, default_location: e.target.value })
                    }
                    placeholder="Downtown Athletics Studio"
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Default virtual meeting link</Label>
                  <Input
                    type="url"
                    value={settingsForm.default_meeting_url}
                    onChange={(e) =>
                      setSettingsForm({ ...settingsForm, default_meeting_url: e.target.value })
                    }
                    placeholder="https://meet.google.com/..."
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-4">
                  <Button type="submit" disabled={saveSettingsMutation.isPending}>
                    <Save className="h-4 w-4" /> Save Booking Rules
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Book Session Dialog */}
      <Dialog open={bookOpen} onOpenChange={setBookOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Book Training Session</DialogTitle>
            <DialogDescription>
              Time is entered in {tz} and stored in UTC with atomic overlap protection.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!bookClientId) return;
              bookMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="bk-client">Client</Label>
              <NativeSelect
                id="bk-client"
                required
                value={bookClientId}
                onChange={(e) => setBookClientId(e.target.value)}
              >
                <option value="">Select client...</option>
                {(dataQuery.data?.clients ?? []).map((c) => (
                  <option key={c.client_id} value={c.client_id}>
                    {c.client.full_name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bk-title">Session title</Label>
              <Input
                id="bk-title"
                required
                value={bookTitle}
                onChange={(e) => setBookTitle(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1.5">
                <Label>Date</Label>
                <Input
                  type="date"
                  required
                  value={bookDate}
                  onChange={(e) => setBookDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Start ({tz.split('/')[1] ?? tz})</Label>
                <Input
                  type="time"
                  required
                  value={bookTime}
                  onChange={(e) => setBookTime(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Duration</Label>
                <NativeSelect
                  value={bookDurationMin}
                  onChange={(e) => setBookDurationMin(Number(e.target.value))}
                >
                  {[30, 45, 60, 75, 90, 120].map((m) => (
                    <option key={m} value={m}>
                      {m} min
                    </option>
                  ))}
                </NativeSelect>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label>Recurrence</Label>
                <NativeSelect
                  value={bookRecurrence}
                  onChange={(e) => setBookRecurrence(e.target.value as '' | RecurrenceRule)}
                >
                  <option value="">One-time</option>
                  <option value="WEEKLY">Repeat weekly</option>
                  <option value="BIWEEKLY">Repeat bi-weekly</option>
                </NativeSelect>
              </div>
              {bookRecurrence && (
                <div className="space-y-1.5">
                  <Label>Occurrences</Label>
                  <Input
                    type="number"
                    min={2}
                    max={12}
                    value={bookRecurrenceCount}
                    onChange={(e) =>
                      setBookRecurrenceCount(Math.min(12, Math.max(2, Number(e.target.value) || 2)))
                    }
                  />
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label>Location</Label>
                <Input
                  value={bookLocation}
                  onChange={(e) => setBookLocation(e.target.value)}
                  placeholder="Optional override"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Meeting URL</Label>
                <Input
                  type="url"
                  value={bookMeetingUrl}
                  onChange={(e) => setBookMeetingUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Shared notes</Label>
              <Textarea
                value={bookSharedNotes}
                onChange={(e) => setBookSharedNotes(e.target.value)}
                placeholder="Visible to both you and the client"
                className="min-h-[64px]"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setBookOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!bookClientId || bookMutation.isPending}>
                {bookMutation.isPending ? 'Booking...' : 'Confirm Booking'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Appointment Detail / Manage Dialog */}
      <Dialog open={Boolean(selectedAppt)} onOpenChange={(o) => !o && setSelectedAppt(null)}>
        <DialogContent>
          {selectedAppt && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <DialogTitle>{selectedAppt.title}</DialogTitle>
                  <Badge
                    variant={
                      selectedAppt.status === 'scheduled'
                        ? 'default'
                        : selectedAppt.status === 'completed'
                          ? 'success'
                          : 'destructive'
                    }
                  >
                    {selectedAppt.status.replace('_', ' ')}
                  </Badge>
                </div>
                <DialogDescription>
                  {selectedAppt.client?.full_name} • {formatDateTimeInTz(selectedAppt.starts_at, tz)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {(selectedAppt.location || selectedAppt.meeting_url) && (
                  <div className="space-y-1 rounded-lg bg-surface p-3 text-xs">
                    {selectedAppt.location && <p>Location: {selectedAppt.location}</p>}
                    {selectedAppt.meeting_url && (
                      <a
                        href={selectedAppt.meeting_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        <Video className="h-3.5 w-3.5" /> Join meeting link
                      </a>
                    )}
                  </div>
                )}

                {selectedAppt.status === 'scheduled' && (
                  <>
                    <div className="space-y-2 rounded-lg border border-line-2 p-3">
                      <p className="flex items-center gap-1.5 text-xs font-bold">
                        <Clock className="h-3.5 w-3.5 text-primary" /> Reschedule
                      </p>
                      <div className="flex gap-2">
                        <Input
                          type="date"
                          value={reschedDate}
                          onChange={(e) => setReschedDate(e.target.value)}
                        />
                        <Input
                          type="time"
                          value={reschedTime}
                          onChange={(e) => setReschedTime(e.target.value)}
                        />
                        <Button
                          size="sm"
                          onClick={() => rescheduleMutation.mutate()}
                          disabled={rescheduleMutation.isPending}
                        >
                          Move
                        </Button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          statusMutation.mutate({ id: selectedAppt.id, status: 'completed' })
                        }
                      >
                        Mark Completed
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          statusMutation.mutate({ id: selectedAppt.id, status: 'no_show' })
                        }
                      >
                        Mark No-Show
                      </Button>
                    </div>

                    <div className="flex gap-2">
                      <Input
                        value={cancelReason}
                        onChange={(e) => setCancelReason(e.target.value)}
                        placeholder="Cancellation reason (optional)"
                      />
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => cancelMutation.mutate()}
                        disabled={cancelMutation.isPending}
                      >
                        <XCircle className="h-4 w-4" /> Cancel
                      </Button>
                    </div>
                  </>
                )}

                {/* Private Trainer Note */}
                <div className="space-y-2 border-t border-overlay-divider pt-3">
                  <Label className="flex items-center gap-1.5 text-xs">
                    <Lock className="h-3.5 w-3.5 text-primary" /> Private trainer note (hidden from
                    client)
                  </Label>
                  <Textarea
                    value={privateApptNote}
                    onChange={(e) => setPrivateApptNote(e.target.value)}
                    placeholder="Private observations about this session..."
                    className="min-h-[70px]"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => savePrivateNoteMutation.mutate()}
                    disabled={savePrivateNoteMutation.isPending}
                  >
                    Save Private Note
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
