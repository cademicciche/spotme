import { useId } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowUpRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ActivityChartPoint {
  label: string;
  /** Upper hatched golden-amber series (positive) */
  secondary: number;
  /** Lower or paired solid warm-terracotta series (rendered as negative for diverging view or positive stacked) */
  primary: number;
}

interface ActivityChartCardProps {
  /** Top-left range / metric selector slot */
  selectorSlot?: React.ReactNode;
  /** Left KPI figure (associated with primary terracotta bar) */
  leftMetric: {
    value: string;
    trend?: string;
    label: string;
  };
  /** Right KPI figure (associated with secondary hatched amber bar) */
  rightMetric: {
    value: string;
    trend?: string;
    label: string;
  };
  data: ActivityChartPoint[];
  /** Chart mode: diverging mirrors Image 1 (upper hatched amber, lower terracotta) */
  diverging?: boolean;
  emptyMessage?: string;
  className?: string;
}

export function ActivityChartCard({
  selectorSlot,
  leftMetric,
  rightMetric,
  data,
  diverging = true,
  emptyMessage = 'Activity will populate as workouts and sessions are logged.',
  className,
}: ActivityChartCardProps) {
  const patternId = useId().replace(/:/g, '');
  const hasValues = data.some((d) => d.primary !== 0 || d.secondary !== 0);

  const chartData = data.map((d) => ({
    label: d.label,
    secondary: Math.max(0, d.secondary),
    primary: diverging ? -Math.abs(d.primary) : Math.max(0, d.primary),
    primaryAbs: Math.abs(d.primary),
  }));

  return (
    <div className={cn('p-5 sm:p-6', className)}>
      {selectorSlot && <div className="mb-3">{selectorSlot}</div>}

      {/* Dual KPI Header matching Image 1 */}
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-baseline gap-2">
            <span className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {leftMetric.value}
            </span>
            {leftMetric.trend && (
              <span className="inline-flex items-center gap-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <ArrowUpRight className="size-3" />
                {leftMetric.trend}
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground-1">
            <span
              className="inline-block h-1.5 w-3 rounded-full bg-[#B56231] dark:bg-[#D9723B]"
              aria-hidden="true"
            />
            <span>{leftMetric.label}</span>
          </div>
        </div>

        <div className="text-right">
          <div className="flex items-baseline justify-end gap-2">
            {rightMetric.trend && (
              <span className="inline-flex items-center gap-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <ArrowUpRight className="size-3" />
                {rightMetric.trend}
              </span>
            )}
            <span className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              {rightMetric.value}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-end gap-1.5 text-xs text-muted-foreground-1">
            <span
              className="inline-block h-2 w-3 rounded-[2px]"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(45deg, #DFB548 0, #DFB548 2px, transparent 2px, transparent 4px)',
              }}
              aria-hidden="true"
            />
            <span>{rightMetric.label}</span>
          </div>
        </div>
      </div>

      {/* Recharts Bar Visualization */}
      <div className="h-56 w-full sm:h-64">
        {!hasValues ? (
          <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-line-2 bg-background-1/40 px-4 text-center">
            <p className="text-sm font-medium text-foreground">No recent chart activity yet</p>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground-1">{emptyMessage}</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              stackOffset={diverging ? 'sign' : undefined}
              margin={{ top: 8, right: 6, left: -16, bottom: 2 }}
              barCategoryGap="24%"
            >
              <defs>
                <pattern
                  id={`hatch-${patternId}`}
                  width="6"
                  height="6"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <rect width="6" height="6" fill="transparent" />
                  <line
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="6"
                    stroke="var(--chart-secondary)"
                    strokeWidth="3.2"
                  />
                </pattern>
              </defs>
              <CartesianGrid
                vertical={false}
                strokeDasharray="3 3"
                stroke="var(--chart-colors-grid-border)"
              />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                fontSize={11}
                stroke="var(--chart-colors-labels)"
                dy={6}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                fontSize={11}
                stroke="var(--chart-colors-labels)"
                tickFormatter={(v: number) => `${Math.abs(v)}`}
              />
              {diverging && (
                <ReferenceLine y={0} stroke="var(--chart-colors-grid-border)" strokeWidth={1} />
              )}
              <Tooltip
                cursor={{ fill: 'var(--surface)', opacity: 0.45 }}
                contentStyle={{
                  backgroundColor: 'var(--card)',
                  borderColor: 'var(--card-line)',
                  color: 'var(--foreground)',
                  borderRadius: '0.75rem',
                  fontSize: '0.75rem',
                  boxShadow: '0 6px 20px rgba(0,0,0,0.08)',
                }}
                formatter={(value: unknown, name: string) => [
                  Math.abs(Number(value ?? 0)),
                  name,
                ]}
              />
              <Bar
                dataKey="secondary"
                name={rightMetric.label}
                stackId="activity"
                fill={`url(#hatch-${patternId})`}
                radius={[3, 3, 0, 0]}
              />
              <Bar
                dataKey="primary"
                name={leftMetric.label}
                stackId="activity"
                fill="var(--chart-primary)"
                radius={diverging ? [0, 0, 3, 3] : [3, 3, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
