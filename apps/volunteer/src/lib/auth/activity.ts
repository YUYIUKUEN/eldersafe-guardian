"use client";

import { VolunteerActivityAction, writeActivityLog } from "@eldersafe/shared";
import { createClient } from "@/lib/supabase/browser";

export async function logVolunteerActivity(input: {
  action: (typeof VolunteerActivityAction)[keyof typeof VolunteerActivityAction];
  userId: string;
  metadata?: Record<string, unknown>;
}) {
  try {
    const supabase = createClient();
    await writeActivityLog(supabase, {
      actorType: "volunteer",
      actorId: input.userId,
      action: input.action,
      targetType: "volunteer",
      targetId: input.userId,
      metadata: input.metadata ?? null,
    });
  } catch {
    // Logging must not block auth UX.
  }
}
