"use client";

import { AdminActivityAction, writeActivityLog } from "@eldersafe/shared";
import { createClient } from "@/lib/supabase/browser";

export async function logAdminActivity(input: {
  action: (typeof AdminActivityAction)[keyof typeof AdminActivityAction];
  userId: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    const supabase = createClient();
    await writeActivityLog(supabase, {
      actorType: "admin",
      actorId: input.userId,
      action: input.action,
      targetType: "admin",
      targetId: input.userId,
      metadata: input.metadata ?? null,
    });
  } catch {
    // Logging must not block auth UX.
  }
}
