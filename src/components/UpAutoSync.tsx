'use client';

import { useEffect } from 'react';
import { useProfile } from '@/components/ProfileProvider';
import { useToast } from '@/components/Toast';
import { revalidateApi } from '@/lib/useApi';

function describe(imported: number, matched: number): string {
    const parts = [];
    if (imported > 0) parts.push(`${imported} new`);
    if (matched > 0) parts.push(`${matched} matched to your entries`);
    return `Up transactions: ${parts.join(', ')}`;
}

/**
 * Syncs with Up when the app opens and when its tab comes back into view. The
 * server skips a sync that follows too closely on the last one. Renders nothing.
 */
export function UpAutoSync() {
    const { activeProfile } = useProfile();
    const { showToast } = useToast();
    const profileId = activeProfile?.id;

    useEffect(() => {
        if (!profileId) return;
        let active = true;
        let reportedError = false;

        async function sync() {
            try {
                const status = await fetch('/api/up', { cache: 'no-store' });
                if (!status.ok) return;
                const { hasToken, link } = await status.json();
                if (!active || !hasToken || !link) return;

                const res = await fetch('/api/up/sync', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: '{}',
                });
                const data = await res.json();
                if (!active) return;
                if (!res.ok) {
                    // Being offline should not nag on every return to the tab.
                    if (!reportedError) showToast(`Up sync failed: ${data.error}`, 'warning');
                    reportedError = true;
                    return;
                }
                reportedError = false;
                if (data.skipped) return;
                if (data.imported + data.matched > 0) showToast(describe(data.imported, data.matched), 'success');
                void revalidateApi();
            } catch (err) {
                console.error('Up sync failed:', err);
            }
        }

        function onVisibilityChange() {
            if (document.visibilityState === 'visible') void sync();
        }

        void sync();
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            active = false;
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, [profileId, showToast]);

    return null;
}
