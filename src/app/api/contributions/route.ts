import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { withErrorHandler } from '@/lib/apiHandler';
import { EXCLUDE_RECONCILIATION_ADJUSTMENTS, STARTING_BALANCE_PAYEE } from '@/lib/budgetUtils';
import { SHARE_PERIODS, summariseContributions, type SharePeriod } from '@/lib/contributions';
import { getProfileId } from '@/lib/profile';
import { toLocalDateString } from '@/lib/utils';
import { idString, monthKey, parseBody, positiveMoneyAmount, requiredText, toCents } from '@/lib/validation';

const contributorFields = {
    name: requiredText(100),
    matchText: requiredText(300).refine(text => text.split(',').some(part => part.trim() !== ''), 'is required'),
    shareAmount: positiveMoneyAmount,
    sharePeriod: z.enum(SHARE_PERIODS),
    startMonth: monthKey,
};
const createSchema = z.object(contributorFields);
const updateSchema = z.object({ id: idString, ...contributorFields });

/** How many senders to offer when setting someone up. */
const MAX_SENDERS = 8;

// GET - Each contributor's payments against their share, and recent senders to choose from
export const GET = withErrorHandler(async (request: NextRequest) => {
    const profileId = await getProfileId(request);
    const people = (await prisma.contributor.findMany({ where: { profileId }, orderBy: { createdAt: 'asc' } }))
        .map(person => ({ ...person, sharePeriod: person.sharePeriod as SharePeriod }));

    const today = new Date(`${toLocalDateString()}T00:00:00.000Z`);
    const recent = new Date(today);
    recent.setUTCMonth(recent.getUTCMonth() - 3);
    const earliest = people.reduce((date, person) => {
        const start = new Date(`${person.startMonth}-01T00:00:00.000Z`);
        return start < date ? start : date;
    }, recent);
    const payments = await prisma.transaction.findMany({
        where: {
            account: { profileId, onBudget: true },
            amount: { gt: 0 },
            transferId: null,
            date: { gte: earliest },
            AND: [
                EXCLUDE_RECONCILIATION_ADJUSTMENTS,
                { OR: [{ payee: null }, { payee: { not: STARTING_BALANCE_PAYEE } }] },
            ],
        },
        select: { date: true, amount: true, payee: true, memo: true },
    });

    const counts = new Map<string, number>();
    for (const { payee, date } of payments) {
        const name = payee?.trim();
        // A comma would be read as two names when matching.
        if (name && !name.includes(',') && date >= recent) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    const senders = [...counts].sort((a, b) => b[1] - a[1]).slice(0, MAX_SENDERS).map(([name]) => name);

    const summaries = summariseContributions(people, payments, today);
    return NextResponse.json({
        contributors: people.map(({ id, name, matchText, shareAmount, sharePeriod, startMonth }, index) => ({
            id, name, matchText, shareAmount, sharePeriod, startMonth,
            balance: summaries[index].balance,
            months: summaries[index].months,
        })),
        senders,
    });
}, 'Fetch contributions');

// POST - Add a contributor
export const POST = withErrorHandler(async (request: NextRequest) => {
    const profileId = await getProfileId(request);
    const parsed = await parseBody(request, createSchema);
    if (!parsed.success) return parsed.response;
    const contributor = await prisma.contributor.create({
        data: { ...parsed.data, shareAmount: toCents(parsed.data.shareAmount), profileId },
    });
    return NextResponse.json({ contributor }, { status: 201 });
}, 'Add contributor');

// PUT - Change a contributor
export const PUT = withErrorHandler(async (request: NextRequest) => {
    const profileId = await getProfileId(request);
    const parsed = await parseBody(request, updateSchema);
    if (!parsed.success) return parsed.response;
    const { id, ...fields } = parsed.data;
    const { count } = await prisma.contributor.updateMany({
        where: { id, profileId },
        data: { ...fields, shareAmount: toCents(fields.shareAmount) },
    });
    if (count === 0) return NextResponse.json({ error: 'Contributor not found' }, { status: 404 });
    return NextResponse.json({ success: true });
}, 'Update contributor');

// DELETE - Stop tracking a contributor. Their transactions are not touched.
export const DELETE = withErrorHandler(async (request: NextRequest) => {
    const profileId = await getProfileId(request);
    const id = new URL(request.url).searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'Missing ID' }, { status: 400 });
    const { count } = await prisma.contributor.deleteMany({ where: { id, profileId } });
    if (count === 0) return NextResponse.json({ error: 'Contributor not found' }, { status: 404 });
    return NextResponse.json({ success: true });
}, 'Remove contributor');
