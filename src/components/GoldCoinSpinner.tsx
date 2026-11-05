'use client';

interface GoldCoinSpinnerProps {
    size?: 'sm' | 'md' | 'lg';
    className?: string;
}

const sizes = {
    sm: 'w-5 h-5',
    md: 'w-8 h-8',
    lg: 'w-11 h-11',
};

/**
 * Loading spinner. (Name kept for existing imports; it used to be a spinning gold coin.)
 * A thin ink ring with a pen-blue arc, to match the ledger look.
 */
export default function GoldCoinSpinner({ size = 'md', className = '' }: GoldCoinSpinnerProps) {
    return (
        <div className={`inline-flex items-center justify-center ${className}`} role="status" aria-label="Loading">
            <svg className={`${sizes[size]} animate-spin motion-reduce:animate-none`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="12" r="9.5" stroke="var(--border-hover)" strokeWidth="2" />
                <path d="M12 2.5a9.5 9.5 0 0 1 9.5 9.5" stroke="var(--gold)" strokeWidth="2" strokeLinecap="round" />
            </svg>
        </div>
    );
}
