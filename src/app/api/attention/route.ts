import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { withErrorHandler } from '@/lib/apiHandler';
import { getCategoryAvailableMap, getMonthOffset, isHiddenCategoriesGroup, isInflowGroup } from '@/lib/budgetHelpers';
import { needsCategoryWhere } from '@/lib/categorise';
import { getProfileId } from '@/lib/profile';
import { countReviews, findUpLink } from '@/lib/upSync';
import { toLocalMonthString } from '@/lib/utils';

/** How far back to look for the month a category went into the red. */
const MAX_MONTHS_BACK = 12;
/** Up syncs whenever the app is open, so a gap this long means it is failing. */
const SYNC_OVERDUE_MS = 24 * 60 * 60_000;

// GET - What the budget is waiting on: overspent categories, missing categories, held Up transactions
export const GET = withErrorHandler(async (request: NextRequest) => {
    const profileId = await getProfileId(request);
    const month = toLocalMonthString();
    const [groups, needsCategory, upLink] = await Promise.all([
        prisma.categoryGroup.findMany({
            where: { profileId, isHidden: false },
            select: { name: true, categories: { where: { isHidden: false }, select: { id: true, name: true } } },
        }),
        prisma.transaction.count({ where: needsCategoryWhere(profileId) }),
        findUpLink(profileId),
    ]);
    const categories = groups
        .filter(group => !isInflowGroup(group.name) && !isHiddenCategoriesGroup(group.name))
        .flatMap(group => group.categories);

    const available = await getCategoryAvailableMap(categories.map(category => category.id), month);
    const overspent = categories
        .map(category => ({ ...category, available: available.get(category.id) ?? 0, since: month }))
        .filter(category => category.available < 0)
        .sort((a, b) => a.available - b.available);

    // Walk back month by month for as long as each one was already overspent.
    let open = overspent;
    for (let back = 1; back < MAX_MONTHS_BACK && open.length > 0; back++) {
        const earlier = getMonthOffset(month, -back);
        const then = await getCategoryAvailableMap(open.map(category => category.id), earlier);
        open = open.filter(category => (then.get(category.id) ?? 0) < 0);
        for (const category of open) category.since = earlier;
    }

    const lastSync = upLink?.lastSyncedAt;
    return NextResponse.json({
        month,
        overspent,
        needsCategory,
        upReviews: upLink ? await countReviews(upLink.id) : 0,
        /** When Up last synced, if that is overdue. */
        upOverdueSince: lastSync && Date.now() - lastSync.getTime() > SYNC_OVERDUE_MS ? lastSync : null,
    });
}, 'Check what needs attention');
