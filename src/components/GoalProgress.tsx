'use client';

import { Check } from 'lucide-react';
import { formatCurrency } from '@/lib/utils';
import { useSettings } from '@/components/SettingsProvider';

interface GoalProgressProps {
    goalType: string | null;
    goalTarget: number | null; // cents
    goalDueDate: string | null;
    goalPercentageComplete: number | null; // 0-100
    goalUnderFunded: number | null; // cents
    goalOverallFunded: number | null; // cents
    goalOverallLeft: number | null; // cents
    available: number; // cents
    assigned: number; // cents
}

export default function GoalProgress({
    goalType,
    goalTarget,
    goalDueDate,
    goalPercentageComplete,
    goalUnderFunded,
    goalOverallFunded,
    goalOverallLeft,
    available,
    assigned,
}: GoalProgressProps) {
    const { settings } = useSettings();
    const currency = settings?.currency || 'AUD';

    function formatGoalCurrency(cents: number): string {
        const hasCents = cents % 100 !== 0;
        return formatCurrency(cents, currency, {
            minimumFractionDigits: hasCents ? 2 : 0,
            maximumFractionDigits: hasCents ? 2 : 0,
            useAbsolute: true,
            showSign: cents < 0,
        });
    }

function getGoalLabel(goalType: string | null): string {
    switch (goalType) {
        case 'TB': return 'Target Balance';
        case 'TBD': return 'Target by Date';
        case 'MF': return 'Monthly';
        case 'NEED': return 'Needed';
        case 'DEBT': return 'Debt';
        default: return goalType || '';
    }
}

function getProgressColor(percentage: number, isUnderFunded: boolean): string {
    if (isUnderFunded) return 'bg-warning';
    if (percentage >= 100) return 'bg-success';
    if (percentage >= 75) return 'bg-gold';
    if (percentage >= 50) return 'bg-warning';
    return 'bg-danger';
}

    if (!goalType) return null;

    const percentage = goalPercentageComplete ?? 0;
    const underFunded = goalUnderFunded ?? 0;
    const isUnderFunded = underFunded > 0;
    const progressColor = getProgressColor(percentage, isUnderFunded);

    // Determine what to show based on goal type
    const renderGoalContent = () => {
        switch (goalType) {
            case 'TB': // Target Balance
                return (
                    <div className={`space-y-1 ${percentage >= 100 ? 'goal-complete-glow' : ''}`}>
                        <div className="flex items-center justify-between text-xs">
                            <span className="text-neutral">
                                {percentage >= 100 ? (
                                    <span className="inline-flex items-center gap-1">
                                        <svg className="w-3 h-3 text-success goal-check-pop" viewBox="0 0 16 16" fill="none"><path d="M3 8.5l3.5 3.5 6.5-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                                        Goal reached!
                                    </span>
                                ) : (
                                    <>Target: {formatGoalCurrency(goalTarget || 0)}</>
                                )}
                            </span>
                            <span className="text-neutral">{percentage}%</span>
                        </div>
                        <div className="h-1.5 bg-background-tertiary rounded-full overflow-hidden">
                            <div 
                                className={`h-full ${progressColor} transition-all duration-300 animate-progress-fill`}
                                style={{ width: `${Math.min(percentage, 100)}%` }}
                            />
                        </div>
                        {isUnderFunded && (
                            <div className="text-xs text-warning font-medium">
                                Needs {formatGoalCurrency(underFunded)}
                            </div>
                        )}
                    </div>
                );

            case 'TBD': // Target by Date
                const dueDate = goalDueDate ? new Date(goalDueDate) : null;
                const monthsLeft = dueDate 
                    ? Math.max(0, (dueDate.getFullYear() - new Date().getFullYear()) * 12 + 
                        (dueDate.getMonth() - new Date().getMonth()))
                    : null;
                
                return (
                    <div className={`space-y-1 ${percentage >= 100 ? 'goal-complete-glow' : ''}`}>
                        <div className="flex items-center justify-between text-xs">
                            <span className="text-neutral">
                                {percentage >= 100 ? (
                                    <span className="inline-flex items-center gap-1">
                                        <svg className="w-3 h-3 text-success goal-check-pop" viewBox="0 0 16 16" fill="none"><path d="M3 8.5l3.5 3.5 6.5-7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
                                        Goal reached!
                                    </span>
                                ) : (
                                    <>{formatGoalCurrency(goalTarget || 0)} by {dueDate?.toLocaleDateString('en-AU', { month: 'short', year: 'numeric' })}</>
                                )}
                            </span>
                            <span className="text-neutral">{percentage}%</span>
                        </div>
                        <div className="h-1.5 bg-background-tertiary rounded-full overflow-hidden">
                            <div 
                                className={`h-full ${progressColor} transition-all duration-300 animate-progress-fill`}
                                style={{ width: `${Math.min(percentage, 100)}%` }}
                            />
                        </div>
                        {isUnderFunded && monthsLeft !== null && monthsLeft > 0 && (
                            <div className="text-xs text-warning font-medium">
                                Needs {formatGoalCurrency(underFunded)}/mo
                            </div>
                        )}
                        {isUnderFunded && (monthsLeft === null || monthsLeft === 0) && (
                            <div className="text-xs text-danger font-medium">
                                {formatGoalCurrency(underFunded)} short!
                            </div>
                        )}
                    </div>
                );

            case 'MF': // Monthly Funding
                // Check assigned this month vs goal, not available balance
                const mfNeeded = Math.max(0, (goalTarget || 0) - assigned);
                const isFunded = mfNeeded === 0;
                return (
                    <div className="flex items-center gap-2">
                        {/* Only exceptions get a badge. Overspending is already shown by the red
                            Available chip, and "funded" is the normal state, so it gets a quiet tick. */}
                        {available < 0 ? null : isFunded ? (
                            <FundedTick />
                        ) : (
                            <span className="text-xs whitespace-nowrap bg-warning/12 text-warning px-2 py-0.5 rounded-full font-medium">
                                Needs {formatGoalCurrency(mfNeeded)}
                            </span>
                        )}
                        <span className="hidden sm:inline text-xs whitespace-nowrap text-neutral">
                            {formatGoalCurrency(goalTarget || 0)}/mo goal
                        </span>
                    </div>
                );

            case 'NEED': // Needed for Spending
                // Calculate underfunded dynamically from current data
                const needUnderFunded = goalTarget ? Math.max(0, goalTarget - available) : underFunded;
                return (
                    <div className="flex items-center gap-2">
                        {needUnderFunded > 0 ? (
                            <span className="text-xs whitespace-nowrap bg-warning/12 text-warning px-2 py-0.5 rounded-full font-medium">
                                Needs {formatGoalCurrency(needUnderFunded)}
                            </span>
                        ) : available >= 0 ? (
                            <FundedTick label="Ready to spend" />
                        ) : null}
                    </div>
                );

            case 'DEBT': // Debt Payoff
                const paidOff = goalOverallFunded ?? 0;
                const remaining = goalOverallLeft ?? 0;
                const total = paidOff + remaining;
                const debtPercentage = total > 0 ? Math.round((paidOff / total) * 100) : 0;
                
                return (
                    <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                            <span className="text-neutral">Debt Progress</span>
                            <span className="text-neutral">{debtPercentage}%</span>
                        </div>
                        <div className="h-1.5 bg-background-tertiary rounded-full overflow-hidden">
                            <div 
                                className="h-full bg-success transition-all duration-300 animate-progress-fill"
                                style={{ width: `${debtPercentage}%` }}
                            />
                        </div>
                        {remaining > 0 && (
                            <div className="text-xs text-neutral">
                                {formatGoalCurrency(remaining)} remaining
                            </div>
                        )}
                    </div>
                );

            default:
                // Fallback for unknown goal types
                return (
                    <span className="text-xs whitespace-nowrap bg-background-tertiary text-neutral px-2 py-0.5 rounded-full">
                        {getGoalLabel(goalType)}
                    </span>
                );
        }
    };

    return (
        <div className="min-w-[140px]">
            {renderGoalContent()}
        </div>
    );
}

function FundedTick({ label = "Goal funded" }: { label?: string }) {
    return (
        <span className="inline-flex text-success" title={label}>
            <Check className="w-3.5 h-3.5" strokeWidth={2.5} aria-hidden="true" />
            <span className="sr-only">{label}</span>
        </span>
    );
}
