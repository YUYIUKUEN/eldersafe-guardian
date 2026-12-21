import { hasSupabaseConfig } from "@eldersafe/shared";
import { createMemoryElderStore } from "./memory-store";
import { createSupabaseElderStore } from "./supabase-store";
import type { ElderStore } from "./types";

export function getElderStore(): ElderStore {
  if (hasSupabaseConfig()) {
    return createSupabaseElderStore();
  }
  return createMemoryElderStore();
}
