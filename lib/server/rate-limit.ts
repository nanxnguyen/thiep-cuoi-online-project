import type { SupabaseClient } from "@supabase/supabase-js";
import { HttpError } from "./http.ts";

export async function consumeRateLimit(
  client: Pick<SupabaseClient, "rpc">,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  const { data, error } = await client.rpc("consume_rate_limit", {
    p_key: key,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) throw new HttpError(500, "Chưa kiểm tra được giới hạn yêu cầu.");
  return data === true;
}

export async function enforceRateLimit(
  client: Pick<SupabaseClient, "rpc">,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<void> {
  if (!await consumeRateLimit(client, key, limit, windowSeconds)) {
    throw new HttpError(429, "Bạn thao tác quá nhanh, hãy thử lại sau.", { "Retry-After": String(windowSeconds) });
  }
}

// Gates a guessable check (edit key) per caller: a bucket holding `limit` failures inside the window blocks every
// further attempt, right or wrong, until it expires. Successful attempts cost nothing, so real owners never trip it.
export async function limitFailures<T>(
  client: Pick<SupabaseClient, "rpc" | "from">,
  key: string,
  limit: number,
  windowSeconds: number,
  attempt: () => Promise<T>,
): Promise<T> {
  const { data, error } = await client.from("rate_limits").select("count, window_started").eq("key", key).maybeSingle();
  if (error) throw new HttpError(500, "Chưa kiểm tra được giới hạn yêu cầu.");
  const row = data as { count: number; window_started: string } | null;
  if (row && row.count >= limit && Date.parse(row.window_started) > Date.now() - windowSeconds * 1000) {
    throw new HttpError(429, "Bạn thử sai quá nhiều lần, hãy thử lại sau.", { "Retry-After": String(windowSeconds) });
  }
  try {
    return await attempt();
  } catch (failure) {
    if (failure instanceof HttpError && (failure.status === 403 || failure.status === 404)) {
      await consumeRateLimit(client, key, limit, windowSeconds);
    }
    throw failure;
  }
}
