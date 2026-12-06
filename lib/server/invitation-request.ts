import { z } from "zod";
import { createHmac } from "node:crypto";
import type { NextRequest } from "next/server";
import { HttpError } from "./http.ts";
import { createAdminClient, createRouteClient } from "./supabase.ts";
import { serverEnv } from "./env.ts";
import { requireInvitationAccess } from "./edit-key.ts";
import { requestFingerprint } from "./public-write.ts";
import { limitFailures } from "./rate-limit.ts";

export function invitationActorKey(userId?: string, editKey?: string) {
  const actor = userId ? `user:${userId}` : editKey ? `edit:${editKey}` : "anonymous";
  return createHmac("sha256", serverEnv().rateLimitHmacSecret).update(actor).digest("hex");
}

export async function invitationRequestAccess(request: NextRequest, id: string) {
  if (!z.uuid().safeParse(id).success) throw new HttpError(404, "Không tìm thấy nội dung này.");
  const routeClient = createRouteClient(request);
  const { data } = await routeClient.client.auth.getUser();
  const editKey = request.headers.get("x-edit-key") ?? undefined;
  const admin = createAdminClient();
  // Every keyed owner route passes here, so wrong-key guessing is capped per IP in one place (pentest 2026-11-07:
  // 101 wrong keys in a burst got no 429). ponytail: verifies the key once more than the handler does (one extra
  // select per keyed request); thread the row through the handlers if that read ever shows up in latency.
  if (editKey) {
    await limitFailures(admin, `edit-key-fail:${requestFingerprint(request.headers)}`, 20, 600, () =>
      requireInvitationAccess({ client: admin, id, editKey, userId: data.user?.id }));
  }
  return {
    admin,
    editKey,
    userId: data.user?.id,
    actorKey: invitationActorKey(data.user?.id, editKey),
    applyCookies: routeClient.applyCookies,
  };
}
