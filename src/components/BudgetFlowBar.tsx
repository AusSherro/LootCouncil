'use client';

import { formatCurrency } from '@/lib/utils';

interface BudgetFlowBarProps {
  /** Total income/inflow for the month (cents) */
  totalIncome: number;
  /** Total assigned to categories (cents) */
  assigned: number;
  /** Ready to assign — unallocated money (cents, can be negative) */
  readyToAssign: number;
  /** Total activity/spending (cents, typically negative) */
  activity: number;
  /** Total overspent across categories (cents, positive value) */
  overspentTotal: number;
  /** Number of overspent categories */
  overspentCount: number;
}

/**
 * A slim ruled strip under the budget header: where this month's money went.
 * Ready to Assign itself lives in the page header; this explains it.
 * Bar colours follow the app's rules: ink = money with a job,
 * green = money still to assign, red = overspent.
 */
export default function BudgetFlowBar({
  totalIncome,
  assigned,
  readyToAssign,
  activity,
  overspentTotal,
  overspentCount,
}: BudgetFlowBarProps) {
  const isOverAssigned = readyToAssign < 0;

  // When over-assigned, assigned exceeds the pool, so it becomes the whole bar
  const totalPool = isOverAssigned ? assigned : assigned + readyToAssign;
  const pct = (cents: number) => (totalPool > 0 ? (cents / totalPool) * 100 : 0);

  const overspentPercent = Math.min(pct(overspentTotal), pct(assigned));
  const healthyAssignedPercent = Math.max(0, pct(assigned) - overspentPercent);
  const unassignedPercent = isOverAssigned ? 0 : pct(readyToAssign);

  return (
    <section aria-label="Month summary" className="border-y border-border py-4">
      <dl className="flex flex-wrap gap-x-10 gap-y-3 text-sm mb-3">
        <Stat label="Income" value={formatCurrency(totalIncome)} />
        <Stat
          label="Assigned"
          swatch="bg-foreground/70"
          value={formatCurrency(assigned)}
          note={totalPool > 0 ? `${Math.round(pct(assigned))}%` : undefined}
        />
        {readyToAssign > 0 && (
          <Stat label="Not yet assigned" swatch="bg-success" value={formatCurrency(readyToAssign)} />
        )}
        {isOverAssigned && (
          <Stat label="Over-assigned" swatch="bg-danger" value={formatCurrency(Math.abs(readyToAssign))} tone="text-danger" />
        )}
        <Stat label="Spent" value={formatCurrency(Math.abs(activity))} />
        {overspentTotal > 0 && (
          <Stat
            label={`Overspent in ${overspentCount} ${overspentCount === 1 ? 'category' : 'categories'}`}
            swatch="bg-danger"
            value={formatCurrency(overspentTotal)}
            tone="text-danger"
          />
        )}
      </dl>

      {totalPool > 0 && (
        <div className="h-2 rounded-full overflow-hidden bg-background-tertiary" aria-hidden="true">
          <div className="h-full w-full flex animate-progress-fill">
            {healthyAssignedPercent > 0 && (
              <div className="h-full bg-foreground/70 transition-[width] duration-500" style={{ width: `${healthyAssignedPercent}%` }} />
            )}
            {overspentPercent > 0 && (
              // min width so a few dollars overspent is still visible
              <div className="h-full bg-danger min-w-1 transition-[width] duration-500" style={{ width: `${overspentPercent}%` }} />
            )}
            {unassignedPercent > 0 && (
              <div className="h-full bg-success transition-[width] duration-500" style={{ width: `${unassignedPercent}%` }} />
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, swatch, note, tone = 'text-foreground' }: {
  label: string;
  value: string;
  swatch?: string;
  note?: string;
  tone?: string;
}) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-neutral">
        {swatch && <span className={`w-2 h-2 rounded-full ${swatch}`} aria-hidden="true" />}
        {label}
      </dt>
      <dd className={`font-semibold tabular-nums ${tone}`}>
        {value}
        {note && <span className="ml-1.5 font-normal text-neutral">{note}</span>}
      </dd>
    </div>
  );
}
