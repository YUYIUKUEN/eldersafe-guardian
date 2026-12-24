import {
  ElderActivityAction,
  clientKeyFromRequest,
  consumeRateLimit,
  toSafeErrorCode,
} from "@eldersafe/shared";
import { transcribeCantoneseAudio } from "@/lib/elder/transcribe-cantonese";
import { resolveElderFromRequest } from "@/lib/elder/request-auth";
import { getElderStore } from "@/lib/elder/store";

export const maxDuration = 60;

const ALLOWED_EXTENSIONS = new Set(["webm", "ogg", "mp4", "m4a", "wav"]);
const ALLOWED_MIME_PREFIXES = ["audio/", "video/webm", "video/mp4"];
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;

function normalizeExtension(raw: string): string | null {
  const cleaned = raw.trim().replace(/^\./, "").toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(cleaned)) return null;
  return cleaned;
}

function isAllowedMime(mimeType: string): boolean {
  const normalized = mimeType.trim().toLowerCase();
  if (!normalized) return false;
  return ALLOWED_MIME_PREFIXES.some(
    (prefix) =>
      normalized === prefix ||
      normalized.startsWith(prefix.endsWith("/") ? prefix : `${prefix};`),
  );
}

export async function POST(request: Request) {
  const elder = await resolveElderFromRequest(request);
  const store = getElderStore();

  if (!elder) {
    await store.writeActivity({
      actorType: "system",
      action: ElderActivityAction.sessionFail,
      metadata: { reason: "transcribe_unauthorized" },
    });
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const limited = consumeRateLimit({
    key: clientKeyFromRequest(request, `elder-transcribe:${elder.id}`),
    limit: 30,
    windowMs: 60 * 60 * 1000,
  });
  if (!limited.ok) {
    return Response.json(
      { error: "rate_limited", retryAfterMs: limited.retryAfterMs },
      { status: 429 },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "invalid_form" }, { status: 400 });
  }

  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size <= 0) {
    return Response.json({ error: "missing_audio" }, { status: 400 });
  }
  if (audio.size > MAX_AUDIO_BYTES) {
    return Response.json({ error: "audio_too_large" }, { status: 400 });
  }

  const mimeType =
    (typeof form.get("mimeType") === "string" && String(form.get("mimeType"))) ||
    audio.type ||
    "audio/webm";
  if (!isAllowedMime(mimeType)) {
    return Response.json({ error: "invalid_audio_type" }, { status: 400 });
  }

  const extensionRaw = form.get("extension");
  const extension =
    typeof extensionRaw === "string" && extensionRaw.trim()
      ? normalizeExtension(extensionRaw)
      : "webm";
  if (!extension) {
    return Response.json({ error: "invalid_audio_extension" }, { status: 400 });
  }

  try {
    const bytes = new Uint8Array(await audio.arrayBuffer());
    const transcript = await transcribeCantoneseAudio({ bytes, extension });
    return Response.json({ transcript });
  } catch (error) {
    return Response.json(
      { error: toSafeErrorCode(error, "transcribe_failed") },
      { status: 500 },
    );
  }
}
