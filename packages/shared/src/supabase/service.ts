import { createClient } from "@supabase/supabase-js";
import {
  getSupabaseAnonConfig,
  getSupabaseServiceRoleKey,
  hasSupabaseConfig,
} from "./env";

/** Service-role client for trusted server paths (elder device flows, health). */
export function createSupabaseServiceClient() {
  const { url } = getSupabaseAnonConfig();
  const serviceRoleKey = getSupabaseServiceRoleKey();
  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/** Returns null when Supabase env is incomplete so callers can use local fallbacks. */
export function tryCreateSupabaseServiceClient() {
  if (!hasSupabaseConfig()) return null;
  return createSupabaseServiceClient();
}
