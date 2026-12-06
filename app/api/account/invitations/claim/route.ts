import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/server/auth";
import { claimInvitation } from "@/lib/server/invitations";
import { parseJson, routeResponse } from "@/lib/server/http";
import { createAdminClient, createRouteClient } from "@/lib/server/supabase";
import { enforceRateLimit } from "@/lib/server/rate-limit";
import { assertSameOrigin } from "@/lib/server/security";

const schema = z.object({ id: z.uuid(), key: z.string().min(20).max(200) });

export async function POST(request: NextRequest) {
  return routeResponse(request, async () => {
    assertSameOrigin(request);
    const input = await parseJson(request, schema);
    const { client, applyCookies } = createRouteClient(request);
    const user = await requireUser(client);
    await enforceRateLimit(createAdminClient(), `claim:${user.id}`, 10, 600);
    return applyCookies(NextResponse.json(await claimInvitation(client, input.id, input.key)));
  });
}
