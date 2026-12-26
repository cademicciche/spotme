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
