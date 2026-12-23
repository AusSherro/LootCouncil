import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/apiHandler';
import { getProfileId } from '@/lib/profile';
import { findUpLink, listReviews, resolveReview } from '@/lib/upSync';
import { idString, parseBody } from '@/lib/validation';

const resolveSchema = z.object({
    id: idString,
    /** The entry (or two) it is the same as. Empty to import it as a new transaction. */
    transactionIds: z.array(idString).max(2),
});

// GET - Up transactions that might already be in the ledger
export const GET = withErrorHandler(async (request: NextRequest) => {
    const link = await findUpLink(await getProfileId(request));
    return NextResponse.json({ reviews: link ? await listReviews(link.id) : [] });
}, 'Load Up matches');

// POST - Answer one of them
export const POST = withErrorHandler(async (request: NextRequest) => {
    const profileId = await getProfileId(request);
    const parsed = await parseBody(request, resolveSchema);
    if (!parsed.success) return parsed.response;
    const error = await resolveReview(profileId, parsed.data.id, parsed.data.transactionIds);
    return error ? NextResponse.json({ error }, { status: 409 }) : NextResponse.json({ success: true });
}, 'Resolve Up match');
