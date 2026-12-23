import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { withErrorHandler } from '@/lib/apiHandler';
import { getProfileId } from '@/lib/profile';
import { UpApiError } from '@/lib/upApi';
import { syncUp } from '@/lib/upSync';
import { parseBody } from '@/lib/validation';

// `force` skips the minimum gap between automatic syncs.
const syncSchema = z.object({ force: z.boolean().optional() });

// POST - Import new settled transactions from Up
export const POST = withErrorHandler(async (request: NextRequest) => {
    const profileId = await getProfileId(request);
    const parsed = await parseBody(request, syncSchema);
    if (!parsed.success) return parsed.response;
    try {
        return NextResponse.json(await syncUp(profileId, parsed.data));
    } catch (error) {
        if (!(error instanceof UpApiError)) throw error;
        return NextResponse.json({ error: error.message }, { status: error.status });
    }
}, 'Sync Up');
