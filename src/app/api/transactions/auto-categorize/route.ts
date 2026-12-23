import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { withErrorHandler } from '@/lib/apiHandler';
import { fillCategories, loadHistoryPicker, loadRuleMatcher, needsCategoryWhere } from '@/lib/categorise';
import { getProfileId } from '@/lib/profile';

// POST - Categorise everything that needs it, from rules first and then from
// how the same payees were categorised before
export const POST = withErrorHandler(async (request: NextRequest) => {
    const profileId = await getProfileId(request);
    const applied = await prisma.$transaction(async tx => {
        const matchRule = await loadRuleMatcher(tx, profileId);
        const pickFromHistory = await loadHistoryPicker(tx, profileId);
        return fillCategories(tx, needsCategoryWhere(profileId), transaction =>
            matchRule(transaction)?.categoryId ?? pickFromHistory(transaction));
    }, { timeout: 60_000 });
    return NextResponse.json({ applied });
}, 'Categorise transactions');
