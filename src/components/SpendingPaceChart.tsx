'use client';

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import ChartTooltip from '@/components/ChartTooltip';
import { OTHER_COLOR, SERIES } from '@/lib/chartColors';
import { formatAxisDollars, formatCurrency, formatDollars } from '@/lib/utils';

export interface SpendingPace {
    month: string;
    previousMonth: string;
    /** Running totals by day, in cents. `current` stops at today. */
    current: number[];
    previous: number[];
}

const monthName = (month: string) =>
    new Date(`${month}-01T00:00:00.000Z`).toLocaleDateString('en-AU', { month: 'long', timeZone: 'UTC' });

/** Spending so far this month, drawn over last month's. */
export default function SpendingPaceChart({ pace, currency }: { pace: SpendingPace; currency: string }) {
    const { current, previous } = pace;
    const thisMonth = monthName(pace.month);
    const lastMonth = monthName(pace.previousMonth);
    const spent = current[current.length - 1] ?? 0;
    // On the 31st, compare with all of a shorter month
    const spentThen = previous[Math.min(current.length, previous.length) - 1] ?? 0;
    const difference = spent - spentThen;
    const whole = (cents: number) => formatCurrency(cents, currency, { useAbsolute: true, minimumFractionDigits: 0, maximumFractionDigits: 0 });

    const rows = Array.from({ length: Math.max(current.length, previous.length) }, (_, index) => ({
        day: index + 1,
        current: index < current.length ? current[index] / 100 : null,
        previous: index < previous.length ? previous[index] / 100 : null,
    }));
    const lines = [
        { key: 'previous', name: lastMonth, color: OTHER_COLOR },
        { key: 'current', name: thisMonth, color: `var(--chart-accent, ${SERIES[0]})` },
    ];

    return (
        <div className="pt-3">
            <p className="text-sm text-neutral">
                <span className="font-semibold text-foreground tabular-nums">{whole(spent)}</span> so far
                {spentThen > 0 && difference !== 0 && `, ${whole(difference)} ${difference > 0 ? 'more' : 'less'} than by this day in ${lastMonth}`}
            </p>
            <div className="h-52 mt-3" role="img" aria-label={`Spending by day in ${thisMonth} compared with ${lastMonth}`}>
                <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 1, height: 1 }}>
                    <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                        <CartesianGrid vertical={false} stroke="var(--border)" />
                        <XAxis dataKey="day" ticks={[1, 8, 15, 22, 29]} stroke="var(--neutral)" fontSize={11} tickLine={false} axisLine={{ stroke: 'var(--border-hover)' }} />
                        <YAxis
                            stroke="var(--neutral)"
                            fontSize={11}
                            tickLine={false}
                            axisLine={false}
                            width={52}
                            tickCount={4}
                            tickFormatter={(value: number) => formatAxisDollars(value, currency)}
                        />
                        <Tooltip
                            content={
                                <ChartTooltip
                                    labelFormatter={day => `Day ${day}`}
                                    formatValue={value => formatDollars(value, currency)}
                                />
                            }
                            cursor={{ stroke: 'var(--border-hover)' }}
                        />
                        {lines.map(line => (
                            <Line
                                key={line.key}
                                type="stepAfter"
                                dataKey={line.key}
                                name={line.name}
                                stroke={line.color}
                                strokeWidth={2}
                                dot={false}
                                activeDot={{ r: 4, stroke: 'var(--background)', strokeWidth: 2 }}
                                animationDuration={750}
                            />
                        ))}
                    </LineChart>
                </ResponsiveContainer>
            </div>
            <div className="mt-2 flex gap-5 text-xs text-neutral">
                {[...lines].reverse().map(line => (
                    <span key={line.key} className="flex items-center gap-2">
                        <span className="w-4 h-0.5 rounded" style={{ backgroundColor: line.color }} />
                        {line.name}
                    </span>
                ))}
            </div>
        </div>
    );
}
