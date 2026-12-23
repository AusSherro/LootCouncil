import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import prisma from '@/lib/prisma';
import { withErrorHandler } from '@/lib/apiHandler';
import { getProfileId } from '@/lib/profile';
import { findOwnedAccount } from '@/lib/profileOwnership';
import { fetchUpAccounts, UpApiError } from '@/lib/upApi';
import { countReviews, findUpLink, getUpToken, UP_PROVIDER } from '@/lib/upSync';
import { idString, isoDate, parseBody, requiredText } from '@/lib/validation';

const tokenSchema = z.object({ token: requiredText(500) });

const linkSchema = z.object({
    upAccountId: idString,
    accountId: idString,
    syncFrom: isoDate,
});

// GET - Connection status. `?accounts=true` also asks Up for its account list.
export const GET = withErrorHandler(async (request: NextRequest) => {
    const profileId = await getProfileId(request);
    const [token, link] = await Promise.all([getUpToken(profileId), findUpLink(profileId)]);

    let upAccounts;
    if (token && new URL(request.url).searchParams.get('accounts') === 'true') {
        try {
            upAccounts = await fetchUpAccounts(token);
        } catch (error) {
            if (!(error instanceof UpApiError)) throw error;
            return NextResponse.json({ error: error.message }, { status: error.status });
        }
    }

    return NextResponse.json({
        hasToken: token !== null,
        link: link && {
            accountId: link.accountId,
            upAccountId: link.upAccountId,
            upAccountName: link.upAccountName,
            syncFrom: link.syncFrom,
            lastSyncedAt: link.lastSyncedAt,
            upBalance: link.upBalance,
        },
        needsReview: link ? await countReviews(link.id) : 0,
        upAccounts,
    });
}, 'Load Up connection');

// POST - Check an access token with Up, then save it
export const POST = withErrorHandler(async (request: NextRequest) => {
    const profileId = await getProfileId(request);
    const parsed = await parseBody(request, tokenSchema);
    if (!parsed.success) return parsed.response;
    const { token } = parsed.data;

    try {
        const upAccounts = await fetchUpAccounts(token);
        await prisma.apiIntegration.upsert({
            where: { provider_profileId: { provider: UP_PROVIDER, profileId } },
            create: { provider: UP_PROVIDER, profileId, apiKey: token, apiSecret: '' },
            update: { apiKey: token, enabled: true },
        });
        return NextResponse.json({ upAccounts });
    } catch (error) {
        if (!(error instanceof UpApiError)) throw error;
        return NextResponse.json({ error: error.message }, { status: error.status });
    }
}, 'Connect Up');

// PUT - Choose which Up account feeds which Loot Council account, and from when
export const PUT = withErrorHandler(async (request: NextRequest) => {
    const profileId = await getProfileId(request);
    const parsed = await parseBody(request, linkSchema);
    if (!parsed.success) return parsed.response;
    const { upAccountId, accountId } = parsed.data;
    const syncFrom = new Date(`${parsed.data.syncFrom.toISOString().slice(0, 10)}T00:00:00.000Z`);

    if (!(await findOwnedAccount(profileId, accountId))) {
        return NextResponse.json({ error: 'Account not found' }, { status: 404 });
    }
    const token = await getUpToken(profileId);
    if (!token) return NextResponse.json({ error: 'Add your Up access token first' }, { status: 400 });

    let upAccount;
    try {
        upAccount = (await fetchUpAccounts(token)).find(account => account.id === upAccountId);
    } catch (error) {
        if (!(error instanceof UpApiError)) throw error;
        return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (!upAccount) return NextResponse.json({ error: 'Up account not found' }, { status: 404 });

    await prisma.$transaction(async tx => {
        const existing = await tx.upLink.findFirst({ where: { account: { profileId } } });
        if (existing && existing.accountId === accountId && existing.upAccountId === upAccountId) {
            // Same pair: keep the history of handled transactions, and look again from the new date.
            await tx.upLink.update({
                where: { id: existing.id },
                data: { syncFrom, upAccountName: upAccount.name, lastSyncedAt: null },
            });
            return;
        }
        if (existing) await tx.upLink.delete({ where: { id: existing.id } });
        await tx.upLink.create({ data: { accountId, upAccountId, upAccountName: upAccount.name, syncFrom } });
    });
    return NextResponse.json({ success: true });
}, 'Link Up account');

// DELETE - Forget the access token. The link stays, so reconnecting later does
// not import anything twice.
export const DELETE = withErrorHandler(async (request: NextRequest) => {
    const profileId = await getProfileId(request);
    await prisma.apiIntegration.deleteMany({ where: { provider: UP_PROVIDER, profileId } });
    return NextResponse.json({ success: true });
}, 'Disconnect Up');
