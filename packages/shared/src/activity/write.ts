import type { ActivityLogInput } from "../elder/activity";

type ActivityLogInsertError = {
  message: string;
};

type ActivityLogsInsertClient = {
  from: (table: "activity_logs") => {
    insert: (values: {
      actor_type: ActivityLogInput["actorType"];
      actor_id: string | null;
      action: string;
      target_type: string | null;
      target_id: string | null;
      metadata: Record<string, unknown> | null;
    }) => PromiseLike<{ error: ActivityLogInsertError | null }>;
  };
};

/**
 * Shared append-only activity log writer.
 * Callers keep their existing success / failure handling.
 */
export async function writeActivityLog(
  client: ActivityLogsInsertClient,
  input: ActivityLogInput,
): Promise<{ error: ActivityLogInsertError | null }> {
  const { error } = await client.from("activity_logs").insert({
    actor_type: input.actorType,
    actor_id: input.actorId ?? null,
    action: input.action,
    target_type: input.targetType ?? null,
    target_id: input.targetId ?? null,
    metadata: input.metadata ?? null,
  });
  return { error: error ?? null };
}
