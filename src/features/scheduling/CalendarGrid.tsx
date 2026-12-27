import { useMemo } from 'react';
import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subWeeks,
} from 'date-fns';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Dumbbell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useDeviceMode } from '@/hooks/useDeviceMode';
import { formatDateKeyInTz, formatTimeInTz } from '@/lib/timezone';
import { cn, WEEKDAY_SHORT } from '@/lib/utils';

export type CalendarViewMode = 'day' | 'week' | 'month';

export interface CalendarEventItem {
  id: string;
  kind: 'appointment' | 'workout';
  title: string;
  subtitle?: string;
  dateKey: string; // YYYY-MM-DD in viewer timezone
  timeLabel?: string;
  status?: string;
  raw?: unknown;
}

interface CalendarGridProps {
  view: CalendarViewMode;
  onViewChange: (v: CalendarViewMode) => void;
  anchorDate: Date;
  onAnchorChange: (d: Date) => void;
  timezone: string;
  events: CalendarEventItem[];
  onSelectEvent?: (ev: CalendarEventItem) => void;
  onSelectDate?: (dateKey: string) => void;
}

export function CalendarGrid({
  view,
  onViewChange,
  anchorDate,
  onAnchorChange,
  timezone,
  events,
  onSelectEvent,
  onSelectDate,
}: CalendarGridProps) {
  const { isMobile } = useDeviceMode();
  const todayKey = formatDateKeyInTz(new Date(), timezone);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of events) {
      const list = map.get(ev.dateKey) ?? [];
      list.push(ev);
      map.set(ev.dateKey, list);
    }
    return map;
  }, [events]);

  const navigate = (dir: -1 | 1) => {
    if (view === 'day') {
      onAnchorChange(dir === 1 ? addDays(anchorDate, 1) : subDays(anchorDate, 1));
    } else if (view === 'week') {
      onAnchorChange(dir === 1 ? addWeeks(anchorDate, 1) : subWeeks(anchorDate, 1));
    } else {
      onAnchorChange(dir === 1 ? addMonths(anchorDate, 1) : subMonths(anchorDate, 1));
    }
  };

  const visibleDays = useMemo(() => {
    if (view === 'day') return [anchorDate];
    if (view === 'week') {
      const start = startOfWeek(anchorDate, { weekStartsOn: 0 });
      return Array.from({ length: 7 }, (_, i) => addDays(start, i));
    }
    const start = startOfWeek(startOfMonth(anchorDate), { weekStartsOn: 0 });
    const end = endOfWeek(endOfMonth(anchorDate), { weekStartsOn: 0 });
    const result: Date[] = [];
    let cur = start;
    while (cur <= end) {
      result.push(cur);
      cur = addDays(cur, 1);
    }
    return result;
  }, [anchorDate, view]);

  const headerLabel =
    view === 'day'
      ? format(anchorDate, 'EEEE, MMMM d, yyyy')
      : view === 'week'
        ? `${format(visibleDays[0], 'MMM d')} – ${format(visibleDays[visibleDays.length - 1], 'MMM d, yyyy')}`
        : format(anchorDate, 'MMMM yyyy');

  // Mobile-optimized touchscreen calendar matching the SpotMe Preline editorial theme
  if (isMobile) {
    const selectedDateKey = format(anchorDate, 'yyyy-MM-dd');
    const selectedDayEvents = eventsByDate.get(selectedDateKey) ?? [];

    const handleSelectMobileDay = (day: Date) => {
      onAnchorChange(day);
      onSelectDate?.(format(day, 'yyyy-MM-dd'));
    };

    const renderAgendaList = () => (
      <div className="rounded-xl border border-card-line bg-card p-4 shadow-2xs">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              {format(anchorDate, 'EEEE, MMM d')}
            </h3>
            <p className="text-xs text-muted-foreground-1">
              {selectedDayEvents.length === 0
                ? 'No events scheduled'
                : `${selectedDayEvents.length} item${selectedDayEvents.length === 1 ? '' : 's'}`}
            </p>
          </div>
          {selectedDateKey === todayKey && (
            <span className="rounded-full bg-primary/12 px-2.5 py-0.5 text-xs font-semibold text-primary">
              Today
            </span>
          )}
        </div>

        {selectedDayEvents.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground-1">
            No appointments or assigned workouts on {format(anchorDate, 'MMMM d')}.
          </p>
        ) : (
          <div className="space-y-2.5">
            {selectedDayEvents.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => onSelectEvent?.(ev)}
                className={cn(
                  'flex min-h-[60px] w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-all active:scale-[0.99] cursor-pointer',
                  ev.kind === 'appointment'
                    ? ev.status === 'cancelled'
                      ? 'border-line-2 bg-surface/50 opacity-70'
                      : 'border-primary/30 bg-primary/8 active:bg-primary/14'
                    : 'border-line-2 bg-background-1/60 active:bg-surface'
                )}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    className={cn(
                      'flex size-10 shrink-0 items-center justify-center rounded-xl',
                      ev.kind === 'appointment'
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-[#FAF0D1] text-[#A5741E] dark:bg-[#DFB548]/15 dark:text-[#EBC86A]'
                    )}
                  >
                    {ev.kind === 'appointment' ? (
                      <CalendarIcon className="size-4.5" />
                    ) : (
                      <Dumbbell className="size-4.5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p
                      className={cn(
                        'truncate text-sm font-semibold text-foreground',
                        ev.status === 'cancelled' && 'line-through'
                      )}
                    >
                      {ev.title}
                    </p>
                    {ev.subtitle && (
                      <p className="truncate text-xs text-muted-foreground-1">{ev.subtitle}</p>
                    )}
                  </div>
                </div>
                {ev.timeLabel && (
                  <span className="shrink-0 text-xs font-bold text-foreground">
                    {ev.timeLabel}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    );

    return (
      <div className="space-y-3.5">
        {/* Mobile Navigation Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="icon"
              onClick={() => navigate(-1)}
              aria-label="Previous"
            >
              <ChevronLeft className="size-5" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onAnchorChange(new Date())}
            >
              Today
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={() => navigate(1)}
              aria-label="Next"
            >
              <ChevronRight className="size-5" />
            </Button>
          </div>
          <h2 className="truncate text-right text-sm font-bold text-foreground">
            {view === 'day'
              ? format(anchorDate, 'MMM d, yyyy')
              : view === 'week'
                ? `${format(visibleDays[0], 'MMM d')} – ${format(visibleDays[6], 'MMM d')}`
                : format(anchorDate, 'MMMM yyyy')}
          </h2>
        </div>

        {/* Full-width Touch Segmented View Switcher */}
        <div className="grid grid-cols-3 rounded-xl bg-surface p-1">
          {(['day', 'week', 'month'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onViewChange(m)}
              className={cn(
                'min-h-11 rounded-lg text-sm font-medium capitalize transition-all cursor-pointer',
                view === m
                  ? 'bg-layer font-semibold text-primary shadow-2xs'
                  : 'text-muted-foreground-1'
              )}
            >
              {m}
            </button>
          ))}
        </div>

        {/* Compact Legend */}
        <div className="flex items-center justify-center gap-5 text-xs text-muted-foreground-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-primary" /> Appointment
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-[#DFB548]" /> Workout
          </span>
        </div>

        {/* Mobile Week Strip */}
        {view === 'week' && (
          <div className="grid grid-cols-7 gap-1 rounded-xl border border-card-line bg-background-1/50 p-1.5">
            {visibleDays.map((day) => {
              const key = format(day, 'yyyy-MM-dd');
              const dayEvents = eventsByDate.get(key) ?? [];
              const isSelected = key === selectedDateKey;
              const isToday = key === todayKey;
              const hasAppt = dayEvents.some((e) => e.kind === 'appointment');
              const hasWorkout = dayEvents.some((e) => e.kind === 'workout');

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectMobileDay(day)}
                  aria-pressed={isSelected}
                  className={cn(
                    'flex min-h-[60px] flex-col items-center justify-center gap-1 rounded-xl py-1.5 transition-all active:scale-95 cursor-pointer',
                    isSelected
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : isToday
                        ? 'bg-primary/12 text-primary'
                        : 'text-foreground active:bg-surface'
                  )}
                >
                  <span
                    className={cn(
                      'text-[10px] font-semibold uppercase',
                      isSelected ? 'text-primary-foreground/85' : 'text-muted-foreground-1'
                    )}
                  >
                    {format(day, 'EEEEE')}
                  </span>
                  <span className="text-sm font-bold leading-none">{format(day, 'd')}</span>
                  <span className="flex h-1.5 items-center gap-0.5">
                    {hasAppt && (
                      <span
                        className={cn(
                          'size-1.5 rounded-full',
                          isSelected ? 'bg-primary-foreground' : 'bg-primary'
                        )}
                      />
                    )}
                    {hasWorkout && (
                      <span
                        className={cn(
                          'size-1.5 rounded-full',
                          isSelected ? 'bg-primary-foreground/75' : 'bg-[#DFB548]'
                        )}
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Mobile Compact Month Grid with Touch Targets & Dots */}
        {view === 'month' && (
          <div className="overflow-hidden rounded-xl border border-card-line bg-background-1/45 p-2">
            <div className="mb-1 grid grid-cols-7">
              {WEEKDAY_SHORT.map((d) => (
                <div
                  key={d}
                  className="py-1 text-center text-[11px] font-semibold uppercase text-muted-foreground-1"
                >
                  {d.slice(0, 2)}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {visibleDays.map((day) => {
                const key = format(day, 'yyyy-MM-dd');
                const dayEvents = eventsByDate.get(key) ?? [];
                const isSelected = key === selectedDateKey;
                const isToday = key === todayKey;
                const inMonth = isSameMonth(day, anchorDate);
                const hasAppt = dayEvents.some((e) => e.kind === 'appointment');
                const hasWorkout = dayEvents.some((e) => e.kind === 'workout');

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleSelectMobileDay(day)}
                    aria-pressed={isSelected}
                    className={cn(
                      'flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-semibold transition-all active:scale-95 cursor-pointer',
                      !inMonth && 'opacity-40',
                      isSelected
                        ? 'bg-primary text-primary-foreground shadow-2xs'
                        : isToday
                          ? 'bg-primary/12 text-primary'
                          : 'text-foreground active:bg-surface'
                    )}
                  >
                    <span>{format(day, 'd')}</span>
                    <span className="flex h-1.5 items-center gap-0.5">
                      {hasAppt && (
                        <span
                          className={cn(
                            'size-1.5 rounded-full',
                            isSelected ? 'bg-primary-foreground' : 'bg-primary'
                          )}
                        />
                      )}
                      {hasWorkout && (
                        <span
                          className={cn(
                            'size-1.5 rounded-full',
                            isSelected ? 'bg-primary-foreground/75' : 'bg-[#DFB548]'
                          )}
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Selected Day Agenda */}
        {renderAgendaList()}
      </div>
    );
  }

  // Existing Desktop & Tablet Calendar Grid (unchanged)
  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon-sm" onClick={() => navigate(-1)} aria-label="Previous">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={() => onAnchorChange(new Date())}>
            Today
          </Button>
          <Button variant="outline" size="icon-sm" onClick={() => navigate(1)} aria-label="Next">
            <ChevronRight className="h-4 w-4" />
          </Button>
          <h2 className="ml-1 text-base font-extrabold text-foreground sm:text-lg">{headerLabel}</h2>
        </div>

        <div className="flex items-center gap-3">
          {/* Legend */}
          <div className="hidden items-center gap-3 text-xs sm:flex">
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <span className="h-2.5 w-2.5 rounded-full bg-primary" /> Appointment
            </span>
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <span className="h-2.5 w-2.5 rounded-full bg-navy-900 dark:bg-slate-300" /> Workout
            </span>
          </div>

          <div className="inline-flex rounded-lg bg-surface p-1">
            {(['day', 'week', 'month'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onViewChange(m)}
                className={cn(
                  'rounded-md px-3 py-1 text-xs font-medium capitalize transition-all cursor-pointer',
                  view === m
                    ? 'bg-layer font-semibold text-primary shadow-2xs'
                    : 'text-muted-foreground-1 hover:text-foreground'
                )}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Day View */}
      {view === 'day' && (
        <div className="rounded-xl border border-card-line bg-card p-4 shadow-2xs">
          {(() => {
            const key = format(anchorDate, 'yyyy-MM-dd');
            const list = eventsByDate.get(key) ?? [];
            if (list.length === 0) {
              return (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  No appointments or assigned workouts on {format(anchorDate, 'MMMM d')}.
                </p>
              );
            }
            return (
              <div className="space-y-2.5">
                {list.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onSelectEvent?.(ev)}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors cursor-pointer',
                      ev.kind === 'appointment'
                        ? 'border-primary/30 bg-primary-soft/50 hover:bg-primary-soft'
                        : 'border-border bg-muted/40 hover:bg-muted/70'
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                          ev.kind === 'appointment'
                            ? 'bg-primary text-white'
                            : 'bg-navy-900 text-white dark:bg-slate-200 dark:text-navy-900'
                        )}
                      >
                        {ev.kind === 'appointment' ? (
                          <CalendarIcon className="h-4 w-4" />
                        ) : (
                          <Dumbbell className="h-4 w-4" />
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-foreground">{ev.title}</p>
                        {ev.subtitle && (
                          <p className="text-xs text-muted-foreground">{ev.subtitle}</p>
                        )}
                      </div>
                    </div>
                    {ev.timeLabel && (
                      <span className="shrink-0 text-xs font-bold text-foreground">
                        {ev.timeLabel}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      {/* Week & Month Grid */}
      {view !== 'day' && (
        <div className="overflow-hidden rounded-xl border border-card-line bg-card shadow-2xs">
          <div className="grid grid-cols-7 border-b border-line-2 bg-surface/60">
            {WEEKDAY_SHORT.map((d) => (
              <div
                key={d}
                className="px-2 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wide text-muted-foreground-1"
              >
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {visibleDays.map((day) => {
              const key = format(day, 'yyyy-MM-dd');
              const dayEvents = eventsByDate.get(key) ?? [];
              const isToday = key === todayKey;
              const inMonth = view === 'week' || isSameMonth(day, anchorDate);

              return (
                <div
                  key={key}
                  onClick={() => onSelectDate?.(key)}
                  className={cn(
                    'min-h-[96px] border-b border-e border-line-2 p-1.5 sm:min-h-[118px] sm:p-2 cursor-pointer transition-colors hover:bg-layer-hover',
                    !inMonth && 'bg-surface/40 opacity-55'
                  )}
                >
                  <div className="mb-1 flex items-center justify-between">
                    <span
                      className={cn(
                        'inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold',
                        isToday ? 'bg-primary text-white' : 'text-foreground'
                      )}
                    >
                      {format(day, 'd')}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {dayEvents.slice(0, 3).map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectEvent?.(ev);
                        }}
                        className={cn(
                          'flex w-full items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-left text-[11px] font-semibold cursor-pointer',
                          ev.kind === 'appointment'
                            ? ev.status === 'cancelled'
                              ? 'bg-muted text-muted-foreground line-through'
                              : 'bg-primary text-white hover:bg-primary-hover'
                            : 'bg-navy-900/10 text-navy-900 dark:bg-slate-200/15 dark:text-slate-100'
                        )}
                      >
                        {ev.kind === 'workout' && <Dumbbell className="h-2.5 w-2.5 shrink-0" />}
                        <span className="truncate">
                          {ev.timeLabel ? `${ev.timeLabel} ` : ''}
                          {ev.title}
                        </span>
                      </button>
                    ))}
                    {dayEvents.length > 3 && (
                      <p className="px-1 text-[10px] font-semibold text-muted-foreground">
                        +{dayEvents.length - 3} more
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function appointmentToCalendarEvent(
  appt: {
    id: string;
    title: string;
    starts_at: string;
    status: string;
    location?: string;
    client?: { full_name: string };
    trainer?: { full_name: string };
  },
  timezone: string,
  viewerRole: 'trainer' | 'client'
): CalendarEventItem {
  const otherName =
    viewerRole === 'trainer' ? appt.client?.full_name : appt.trainer?.full_name;
  return {
    id: `appt-${appt.id}`,
    kind: 'appointment',
    title: otherName ? `${appt.title} • ${otherName}` : appt.title,
    subtitle: [appt.location, appt.status.replace('_', ' ')].filter(Boolean).join(' • '),
    dateKey: formatDateKeyInTz(appt.starts_at, timezone),
    timeLabel: formatTimeInTz(appt.starts_at, timezone),
    status: appt.status,
    raw: appt,
  };
}
