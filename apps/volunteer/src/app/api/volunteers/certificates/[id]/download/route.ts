import {
  canAccessVolunteerApp,
  CERTIFICATES_BUCKET,
  createSupabaseServiceClient,
  loadAccessContext,
  VolunteerActivityAction,
  writeActivityLog,
  isUuid,
  jsonSafeError,
  toSafeErrorCode,
} from "@eldersafe/shared";
import { createClient } from "@/lib/supabase/server";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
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

  const { id } = await context.params;
  if (!isUuid(id)) {
    return Response.json({ error: "invalid_id" }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("certificates")
    .select("id, file_path, year_month, rank, volunteer_id")
    .eq("id", id)
    .eq("volunteer_id", user.id)
    .maybeSingle();

  if (error) {
    return jsonSafeError(error, "load_failed", 500);
  }
  if (!data) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }

  try {
    const service = createSupabaseServiceClient();
    const { data: signed, error: signedError } = await service.storage
      .from(CERTIFICATES_BUCKET)
      .createSignedUrl(data.file_path as string, 60 * 10);

    if (signedError || !signed?.signedUrl) {
      throw new Error(signedError?.message ?? "signed_url_failed");
    }

    await writeActivityLog(supabase, {
      actorType: "volunteer",
      actorId: user.id,
      action: VolunteerActivityAction.certificateDownload,
      targetType: "certificate",
      targetId: id,
      metadata: {
        yearMonth: data.year_month,
        rank: data.rank,
      },
    });

    return Response.json({ url: signed.signedUrl });
  } catch (err) {
    return jsonSafeError(err, "download_failed", 500);
  }
}
