import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  addDays,
  addMonths,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import {
  ArrowUpRight,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Dumbbell,
  Target,
} from 'lucide-react';
import { UserAvatar } from '@/components/ui/feedback';
import { formatDateKeyInTz } from '@/lib/timezone';
import { cn } from '@/lib/utils';

export interface MiniCalendarEvent {
  id: string;
  kind: 'appointment' | 'workout';
  title: string;
  subtitle?: string;
  dateKey: string; // YYYY-MM-DD in viewer timezone
  timeLabel?: string;
  avatarName?: string;
  avatarUrl?: string | null;
  status?: string;
  to?: string;
}

export interface GoalMetricRow {
  id: string;
  label: string;
  value: string;
  /** 1 = Needs focus (1 bar), 2 = On track (2 bars), 3 = Good / Achieved (3 bars) */
  level: 1 | 2 | 3;
  statusLabel: string;
}

interface DashboardRightPanelProps {
  /** Calendar section title (defaults to "Calendar") */
  calendarTitle?: string;
  /** Viewer timezone for highlighting today */
  timezone: string;
  /** Appointments & scheduled workouts shown on the mini-calendar and agenda */
  events: MiniCalendarEvent[];
  /** Route for "View all >" link in the calendar section */
  calendarLinkTo: string;
  /** Goals section title (defaults to "Current goals") */
  goalsTitle?: string;
  /** Overall goal progress score 0-100 displayed inside the segmented ring */
  goalScore: number;
  /** Optional trend badge text like "+12%" or "3/4 on track" */
  goalTrendLabel?: string;
  /** Optional stated personal / client goal text from profile.goals */
  statedGoalText?: string | null;
  /** Route to edit/view goals (e.g. /client/profile or /trainer/clients/:id) */
  goalsLinkTo: string;
  /** Tooltip / aria-label for the goals expand button */
  goalsLinkLabel?: string;
  /** Structured goal metric rows with 3-bar status meters */
  goalItems: GoalMetricRow[];
  /** Optional loading state */
  loading?: boolean;
}

const WEEKDAY_INITIALS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function SegmentedScoreRing({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const totalSegments = 12;
  const filledSegments = Math.round((clamped / 100) * totalSegments);

  return (
    <svg
      viewBox="0 0 44 44"
      className="size-11 shrink-0"
      aria-label={`Goal progress ${clamped}%`}
    >
      {Array.from({ length: totalSegments }, (_, i) => {
        const angle = (i / totalSegments) * 360 - 90;
        const rad = (angle * Math.PI) / 180;
        const innerR = 11.5;
        const outerR = 18.5;
        const x1 = 22 + innerR * Math.cos(rad);
        const y1 = 22 + innerR * Math.sin(rad);
        const x2 = 22 + outerR * Math.cos(rad);
        const y2 = 22 + outerR * Math.sin(rad);
        const active = i < filledSegments;

        return (
          <line
            key={i}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={active ? 'var(--chart-primary)' : 'var(--border-line-2)'}
            strokeWidth={3.2}
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
}

function StatusBars({ level, label }: { level: 1 | 2 | 3; label: string }) {
  const activeColor =
    level === 3
      ? 'bg-[#B56231] dark:bg-[#E4682E]'
      : level === 2
        ? 'bg-[#DFB548]'
        : 'bg-[#E4682E]';
  const labelColor =
    level === 3
      ? 'text-[#9C5226] dark:text-[#F3B28C]'
      : level === 2
        ? 'text-[#A5741E] dark:text-[#EBC86A]'
        : 'text-primary';

  return (
    <div className="flex shrink-0 flex-col items-end gap-1">
      <div className="flex items-center gap-0.5" aria-hidden="true">
        {[1, 2, 3].map((bar) => (
          <span
            key={bar}
            className={cn(
              'h-3 w-1 rounded-full transition-colors',
              bar <= level ? activeColor : 'bg-border'
            )}
          />
        ))}
      </div>
      <span className={cn('text-[11px] font-medium leading-none', labelColor)}>{label}</span>
    </div>
  );
}

export function DashboardRightPanel({
  calendarTitle = 'Calendar',
  timezone,
  events,
  calendarLinkTo,
  goalsTitle = 'Current goals',
  goalScore,
  goalTrendLabel,
  statedGoalText,
  goalsLinkTo,
  goalsLinkLabel = 'View goals',
  goalItems,
  loading = false,
}: DashboardRightPanelProps) {
  const todayKey = formatDateKeyInTz(new Date(), timezone);
  const [monthDate, setMonthDate] = useState<Date>(() => new Date());
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, MiniCalendarEvent[]>();
    for (const ev of events) {
      const list = map.get(ev.dateKey) ?? [];
      list.push(ev);
      map.set(ev.dateKey, list);
    }
    return map;
  }, [events]);

  const calendarDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(monthDate), { weekStartsOn: 0 });
    const end = endOfWeek(endOfMonth(monthDate), { weekStartsOn: 0 });
    const days: Date[] = [];
    let cur = start;
    while (cur <= end) {
      days.push(cur);
      cur = addDays(cur, 1);
    }
    return days;
  }, [monthDate]);

  const displayedAgenda = useMemo(() => {
    if (selectedDateKey) {
      return eventsByDate.get(selectedDateKey) ?? [];
    }
    // Show upcoming events starting from today, or most recent events if none upcoming
    const upcoming = events
      .filter((e) => e.dateKey >= todayKey)
      .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    return (upcoming.length > 0 ? upcoming : events).slice(0, 4);
  }, [events, eventsByDate, selectedDateKey, todayKey]);

  const agendaHeading = selectedDateKey
    ? selectedDateKey === todayKey
      ? 'Today'
      : format(new Date(`${selectedDateKey}T12:00:00`), 'EEE, MMM d')
    : 'Upcoming schedule';

  return (
    <aside
      aria-label="Calendar and current goals"
      className="flex flex-col border-t border-line-2 xl:border-s xl:border-t-0"
    >
      {/* Top Section: Calendar */}
      <section className="border-b border-line-2 p-5">
        <div className="mb-3.5 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-foreground">{calendarTitle}</h2>
          <div className="flex items-center gap-1">
            <span className="mr-1 text-xs font-medium text-muted-foreground-1">
              {format(monthDate, 'MMM yyyy')}
            </span>
            <button
              type="button"
              onClick={() => setMonthDate((d) => subMonths(d, 1))}
              aria-label="Previous month"
              className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground-1 hover:bg-surface hover:text-foreground cursor-pointer mobile:size-10 mobile:rounded-xl"
            >
              <ChevronLeft className="size-3.5 mobile:size-4.5" />
            </button>
            <button
              type="button"
              onClick={() => setMonthDate((d) => addMonths(d, 1))}
              aria-label="Next month"
              className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground-1 hover:bg-surface hover:text-foreground cursor-pointer mobile:size-10 mobile:rounded-xl"
            >
              <ChevronRight className="size-3.5 mobile:size-4.5" />
            </button>
          </div>
        </div>

        {/* Mini Month Grid */}
        <div className="rounded-xl border border-line-2 bg-background-1/45 p-2.5">
          <div className="mb-1 grid grid-cols-7 text-center">
            {WEEKDAY_INITIALS.map((letter, idx) => (
              <span
                key={idx}
                className="py-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground-1"
              >
                {letter}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-y-0.5 text-center">
            {calendarDays.map((day) => {
              const key = format(day, 'yyyy-MM-dd');
              const inMonth = isSameMonth(day, monthDate);
              const isToday = key === todayKey;
              const isSelected = key === selectedDateKey;
              const dayEvents = eventsByDate.get(key) ?? [];
              const hasAppt = dayEvents.some((e) => e.kind === 'appointment');
              const hasWorkout = dayEvents.some((e) => e.kind === 'workout');

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() =>
                    setSelectedDateKey((prev) => (prev === key ? null : key))
                  }
                  aria-label={format(day, 'MMMM d, yyyy')}
                  className={cn(
                    'relative mx-auto flex size-8 flex-col items-center justify-center rounded-lg text-xs transition-colors cursor-pointer mobile:size-10 mobile:min-h-11 mobile:rounded-xl mobile:text-sm',
                    !inMonth && 'text-muted-foreground-1/45',
                    inMonth && !isToday && !isSelected && 'text-foreground hover:bg-surface',
                    isToday &&
                      !isSelected &&
                      'bg-primary font-semibold text-primary-foreground shadow-2xs',
                    isSelected &&
                      'bg-inverse font-semibold text-foreground-inverse shadow-2xs'
                  )}
                >
                  <span className="leading-none">{format(day, 'd')}</span>
                  {(hasAppt || hasWorkout) && (
                    <span className="mt-0.5 flex items-center gap-0.5" aria-hidden="true">
                      {hasAppt && (
                        <span
                          className={cn(
                            'size-1 rounded-full',
                            isToday || isSelected ? 'bg-current' : 'bg-primary'
                          )}
                        />
                      )}
                      {hasWorkout && (
                        <span
                          className={cn(
                            'size-1 rounded-full',
                            isToday || isSelected ? 'bg-current opacity-80' : 'bg-[#DFB548]'
                          )}
                        />
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day / Upcoming Agenda */}
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground-1">{agendaHeading}</span>
            {selectedDateKey && (
              <button
                type="button"
                onClick={() => setSelectedDateKey(null)}
                className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
              >
                Show upcoming
              </button>
            )}
          </div>

          {loading ? (
            <div className="space-y-2">
              <div className="h-12 animate-pulse rounded-lg bg-surface" />
              <div className="h-12 animate-pulse rounded-lg bg-surface" />
            </div>
          ) : displayedAgenda.length === 0 ? (
            <div className="rounded-lg border border-dashed border-line-2 px-3 py-4 text-center">
              <p className="text-xs text-muted-foreground-1">
                {selectedDateKey
                  ? 'No sessions or workouts on this day.'
                  : 'No upcoming sessions scheduled.'}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {displayedAgenda.map((ev) => {
                const rowContent = (
                  <div className="flex items-center gap-2.5 rounded-lg border border-line-2 bg-card px-2.5 py-2 transition-colors hover:bg-layer-hover mobile:min-h-14 mobile:rounded-xl mobile:px-3 mobile:py-2.5">
                    {ev.avatarName ? (
                      <UserAvatar
                        name={ev.avatarName}
                        avatarUrl={ev.avatarUrl}
                        size="sm"
                        className="size-7 text-[10px]"
                      />
                    ) : (
                      <span
                        className={cn(
                          'inline-flex size-7 shrink-0 items-center justify-center rounded-full',
                          ev.kind === 'appointment'
                            ? 'bg-primary/12 text-primary'
                            : 'bg-[#FAF0D1] text-[#A5741E] dark:bg-[#DFB548]/15 dark:text-[#EBC86A]'
                        )}
                      >
                        {ev.kind === 'appointment' ? (
                          <CalendarIcon className="size-3.5" />
                        ) : (
                          <Dumbbell className="size-3.5" />
                        )}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-foreground">{ev.title}</p>
                      <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground-1">
                        <Clock className="size-2.5 shrink-0" />
                        <span>
                          {format(new Date(`${ev.dateKey}T12:00:00`), 'MMM d')}
                          {ev.timeLabel ? ` · ${ev.timeLabel}` : ''}
                          {ev.subtitle ? ` · ${ev.subtitle}` : ''}
                        </span>
                      </p>
                    </div>
                  </div>
                );

                return ev.to ? (
                  <Link key={ev.id} to={ev.to} className="block">
                    {rowContent}
                  </Link>
                ) : (
                  <div key={ev.id}>{rowContent}</div>
                );
              })}
            </div>
          )}

          <Link
            to={calendarLinkTo}
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline mobile:min-h-11 mobile:text-sm"
          >
            View all <ChevronRight className="size-3.5" />
          </Link>
        </div>
      </section>

      {/* Bottom Section: Current Goals */}
      <section className="flex-1 p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <SegmentedScoreRing score={goalScore} />
            <div>
              <h2 className="text-xs font-medium text-muted-foreground-1">{goalsTitle}</h2>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="text-base font-bold text-foreground">{goalScore}%</span>
                {goalTrendLabel && (
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    {goalTrendLabel}
                  </span>
                )}
              </div>
            </div>
          </div>

          <Link
            to={goalsLinkTo}
            aria-label={goalsLinkLabel}
            className="inline-flex size-8 items-center justify-center rounded-full border border-line-2 text-muted-foreground-1 transition-colors hover:bg-surface hover:text-foreground mobile:size-11"
          >
            <ArrowUpRight className="size-3.5 mobile:size-4.5" />
          </Link>
        </div>

        {/* Primary stated goal banner when present */}
        {statedGoalText ? (
          <div className="mt-4 rounded-xl border border-line-2 bg-background-1/55 px-3 py-2.5">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground-1">
              <Target className="size-3 text-primary" /> Focus goal
            </p>
            <p className="mt-1 text-xs leading-relaxed text-foreground">{statedGoalText}</p>
          </div>
        ) : null}

        {/* Structured Goal Rows (matching Image 1's 3-bar status rows) */}
        <div className="mt-4 space-y-3.5">
          {goalItems.map((item) => (
            <div key={item.id} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-xs text-muted-foreground-1">{item.label}</p>
                <p className="mt-0.5 truncate text-sm font-medium text-foreground">{item.value}</p>
              </div>
              <StatusBars level={item.level} label={item.statusLabel} />
            </div>
          ))}
        </div>
      </section>
    </aside>
  );
}
