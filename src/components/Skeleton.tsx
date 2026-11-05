'use client';

import type { ReactNode } from 'react';

// Base skeleton component with premium shimmer animation
function Skeleton({ className = '' }: { className?: string }) {
    return (
        <div className={`skeleton-shimmer ${className}`} />
    );
}

// Text line skeleton
function SkeletonText({ width = 'w-full', height = 'h-4' }: { width?: string; height?: string }) {
    return <Skeleton className={`${width} ${height}`} />;
}

// Card skeleton
export function SkeletonCard({ children, className = '' }: { children?: ReactNode; className?: string }) {
    return (
        <div className={`card ${className}`}>
            {children}
        </div>
    );
}

// Chart card skeleton — title + plot area, so a loading report never shows an empty box
export function SkeletonChartCard() {
    return (
        <SkeletonCard className="space-y-4">
            <SkeletonText width="w-48" height="h-5" />
            <SkeletonText width="w-24" height="h-3" />
            <Skeleton className="h-72 w-full rounded-lg" />
        </SkeletonCard>
    );
}

// Stat card skeleton
function SkeletonStatCard() {
    return (
        <SkeletonCard className="space-y-3">
            <div className="flex items-center gap-2">
                <Skeleton className="w-9 h-9 rounded-lg" />
                <SkeletonText width="w-24" />
            </div>
            <SkeletonText width="w-32" height="h-8" />
            <SkeletonText width="w-20" height="h-3" />
        </SkeletonCard>
    );
}

// Transaction row skeleton
function SkeletonTransactionRow() {
    return (
        <>
            {/* Desktop skeleton */}
            <div className="hidden lg:grid lc-table-row grid-cols-[32px_80px_1fr_1fr_1fr_120px_40px]">
                <div className="flex items-center justify-center">
                    <Skeleton className="w-4 h-4" />
                </div>
                <SkeletonText width="w-16" />
                <SkeletonText width="w-32" />
                <SkeletonText width="w-24" />
                <SkeletonText width="w-40" />
                <div className="flex justify-end">
                    <SkeletonText width="w-20" />
                </div>
                <div />
            </div>
            {/* Mobile skeleton */}
            <div className="lg:hidden flex items-center gap-3 px-4 py-3 border-b border-border/50">
                <Skeleton className="w-8 h-8 rounded-full flex-shrink-0" />
                <div className="flex-1 space-y-1.5">
                    <div className="flex justify-between">
                        <SkeletonText width="w-28" />
                        <SkeletonText width="w-16" />
                    </div>
                    <SkeletonText width="w-36" height="h-2.5" />
                </div>
            </div>
        </>
    );
}

// Transaction list skeleton
export function SkeletonTransactionList({ rows = 8 }: { rows?: number }) {
    return (
        <div className="space-y-1">
            {Array.from({ length: rows }).map((_, i) => (
                <SkeletonTransactionRow key={i} />
            ))}
        </div>
    );
}

// Dashboard skeleton
export function SkeletonDashboard() {
    return (
        <div className="p-6 lg:p-8 space-y-6">
            {/* Header */}
            <div className="space-y-1">
                <SkeletonText width="w-24" height="h-4" />
                <SkeletonText width="w-32" height="h-8" />
            </div>
            
            {/* Stats */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="lg:col-span-2">
                    <SkeletonStatCard />
                </div>
                <SkeletonStatCard />
                <SkeletonStatCard />
            </div>
            
            {/* Secondary */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <SkeletonStatCard />
                <div className="lg:col-span-2">
                    <SkeletonCard className="h-48" />
                </div>
            </div>
        </div>
    );
}


