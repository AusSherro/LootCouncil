import type { ReactNode } from 'react';

/**
 * Shared "ledger book" building blocks. Styles live in globals.css
 * (.ledger-title, .ledger-heading, .ledger-line, .ledger-total).
 */

export function PageHeader({ title, subtitle, actions, children }: {
    title: ReactNode;
    subtitle?: ReactNode;
    /** Buttons or controls aligned to the right on desktop */
    actions?: ReactNode;
    /** Extra content under the subtitle (e.g. a status line) */
    children?: ReactNode;
}) {
    return (
        <header className="mb-8 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
                <h1 className="ledger-title text-3xl lg:text-[2.75rem]">{title}</h1>
                {subtitle && <p className="mt-2 text-neutral">{subtitle}</p>}
                {children}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2 lg:justify-end">{actions}</div>}
        </header>
    );
}

export function SectionHeading({ title, action, as: Tag = 'h2', id }: {
    title: ReactNode;
    action?: ReactNode;
    as?: 'h2' | 'h3';
    id?: string;
}) {
    return (
        <div className="ledger-heading">
            <Tag id={id}>{title}</Tag>
            {action && <div className="text-sm">{action}</div>}
        </div>
    );
}

/** Label ....... figure, on its own ruled line */
export function LedgerLine({ label, figure, figureClassName = 'text-foreground font-medium', className = '' }: {
    label: ReactNode;
    figure: ReactNode;
    figureClassName?: string;
    className?: string;
}) {
    return (
        <div className={`ledger-line ${className}`}>
            <span className="text-foreground">{label}</span>
            <span className="ledger-leader" aria-hidden="true" />
            <span className={`ledger-figure ${figureClassName}`}>{figure}</span>
        </div>
    );
}
