import {
  canAccessVolunteerApp,
  loadAccessContext,
  validateResetPasswordInput,
  VolunteerActivityAction,
  writeActivityLog,
  jsonSafeError,
  readJsonBody,
  toSafeErrorCode,
} from "@eldersafe/shared";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const parsed = await readJsonBody<unknown>(request);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }
  const body = parsed.value;

  const validated = validateResetPasswordInput(
    (body ?? {}) as { password?: unknown },
  );
  if (!validated.value) {
    return Response.json(
      { error: "validation_failed", issues: validated.issues },
      { status: 400 },
    );
  }

  let supabase;
  try {
    supabase = await createClient();
  } catch {
    return Response.json({ error: "supabase_not_configured" }, { status: 503 });
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const access = await loadAccessContext(supabase, user.id);
  if (!canAccessVolunteerApp(access)) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }

  const { error } = await supabase.auth.updateUser({
    password: validated.value.password,
  });

  if (error) {
    return jsonSafeError(error, "password_change_failed", 500);
  }

  await writeActivityLog(supabase, {
    actorType: "volunteer",
    actorId: user.id,
    action: VolunteerActivityAction.passwordChange,
    targetType: "volunteer",
    targetId: user.id,
    metadata: null,
  });

  return Response.json({ ok: true });
}
