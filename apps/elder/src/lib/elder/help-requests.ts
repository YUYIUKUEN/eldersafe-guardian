import { randomUUID } from "node:crypto";
import {
  confirmHelpRequestWithPoints,
  createSupabaseServiceClient,
  normalizeElderRating,
  tryGetSupabaseAnonConfig,
  tryGetSupabaseServiceRoleKey,
  type AwardPointsResult,
  type HelpMeetingType,
} from "@eldersafe/shared";
import type {
  HelpRequestListItem,
  HelpRequestStatus,
} from "./help-request-types";
import { canElderCancelHelpRequest } from "./help-request-types";

export type { HelpRequestListItem, HelpRequestStatus } from "./help-request-types";

export type HelpRequestRecord = {
  id: string;
  elderId: string;
  audioPath: string;
  status: HelpRequestStatus;
  latitude: number | null;
  longitude: number | null;
  meetingType: HelpMeetingType | null;
  meetingPlace: string | null;
  volunteerId: string | null;
  volunteerName: string | null;
  volunteerPhone: string | null;
  createdAt: string;
  acceptedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  elderConfirmedAt: string | null;
  transcript: string | null;
};

export type CreateHelpRequestInput = {
  elderId: string;
  audioBytes: Uint8Array;
  mimeType: string;
  extension: string;
  meetingType: HelpMeetingType;
  meetingPlace: string;
  transcript: string | null;
};

const HELP_REQUEST_SELECT =
  "id, elder_id, audio_path, transcript, status, latitude, longitude, meeting_type, meeting_place, volunteer_id, created_at, accepted_at, completed_at, cancelled_at, elder_confirmed_at";

const VOICE_BUCKET = "voice-recordings";

type MemoryHelpState = {
  requests: Map<string, HelpRequestRecord>;
  files: Map<string, Uint8Array>;
  listeners: Set<() => void>;
};

function getMemoryHelpState(): MemoryHelpState {
  const key = "__eldersafe_help_requests_memory__";
  const g = globalThis as typeof globalThis & {
    [key]?: MemoryHelpState;
  };
  if (!g[key]) {
    g[key] = {
      requests: new Map(),
      files: new Map(),
      listeners: new Set(),
    };
  }
  return g[key];
}

function notifyMemoryListeners() {
  const state = getMemoryHelpState();
  for (const listener of state.listeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors.
    }
  }
}

/** Memory-mode pub/sub used by the live stream when Supabase is offline. */
export function subscribeMemoryHelpRequests(listener: () => void): () => void {
  const state = getMemoryHelpState();
  state.listeners.add(listener);
  return () => {
    state.listeners.delete(listener);
  };
}

function hasSupabaseConfig(): boolean {
  return Boolean(tryGetSupabaseAnonConfig() && tryGetSupabaseServiceRoleKey());
}

function toListItem(record: HelpRequestRecord): HelpRequestListItem {
  const awaitingElderConfirm =
    record.status === "accepted" &&
    record.completedAt != null &&
    record.elderConfirmedAt == null;
  const volunteerVisible =
    record.status === "accepted" || record.status === "completed";
  return {
    id: record.id,
    status: record.status,
    volunteerName: record.volunteerName,
    volunteerPhone: volunteerVisible ? (record.volunteerPhone ?? null) : null,
    meetingType: record.meetingType,
    meetingPlace: record.meetingPlace,
    createdAt: record.createdAt,
    acceptedAt: record.acceptedAt,
    completedAt: record.completedAt,
    cancelledAt: record.cancelledAt,
    elderConfirmedAt: record.elderConfirmedAt,
    awaitingElderConfirm,
    canCancel: canElderCancelHelpRequest(record),
    canConfirm: awaitingElderConfirm,
    transcript: record.transcript,
  };
}

export function toPublicHelpRequest(
  record: HelpRequestRecord,
): HelpRequestListItem {
  return toListItem(record);
}

async function findOpenHelpRequest(
  elderId: string,
): Promise<{
  record: HelpRequestRecord | null;
  storeMode: "supabase" | "memory";
}> {
  const { items, storeMode } = await listHelpRequestsForElder(elderId);
  const open = items.find(
    (item) =>
      item.status === "pending" ||
      (item.status === "accepted" && item.elderConfirmedAt == null),
  );
  if (!open) return { record: null, storeMode };
  const { record } = await getHelpRequestForElder(open.id, elderId);
  return { record, storeMode };
}

export async function createHelpRequest(
  input: CreateHelpRequestInput,
): Promise<{
  record: HelpRequestRecord;
  storeMode: "supabase" | "memory";
  reused: boolean;
}> {
  const existing = await findOpenHelpRequest(input.elderId);
  if (existing.record) {
    return {
      record: existing.record,
      storeMode: existing.storeMode,
      reused: true,
    };
  }

  if (hasSupabaseConfig()) {
    const created = await createWithSupabase(input);
    return { ...created, reused: false };
  }
  const created = await createWithMemory(input);
  return { ...created, reused: false };
}

export async function listHelpRequestsForElder(
  elderId: string,
): Promise<{
  items: HelpRequestListItem[];
  storeMode: "supabase" | "memory";
}> {
  if (hasSupabaseConfig()) {
    const records = await listWithSupabase(elderId);
    return {
      storeMode: "supabase",
      items: records.map(toListItem),
    };
  }
  const state = getMemoryHelpState();
  const records = [...state.requests.values()]
    .filter((record) => record.elderId === elderId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { storeMode: "memory", items: records.map(toListItem) };
}

export async function getHelpRequestForElder(
  id: string,
  elderId: string,
): Promise<{
  record: HelpRequestRecord | null;
  storeMode: "supabase" | "memory";
}> {
  if (hasSupabaseConfig()) {
    const record = await getOneWithSupabase(id, elderId);
    return { record, storeMode: "supabase" };
  }

  const state = getMemoryHelpState();
  const record = state.requests.get(id) ?? null;
  if (!record || record.elderId !== elderId) {
    return { record: null, storeMode: "memory" };
  }
  return { record, storeMode: "memory" };
}

export async function cancelHelpRequestForElder(input: {
  id: string;
  elderId: string;
}): Promise<{ record: HelpRequestRecord; storeMode: "supabase" | "memory" }> {
  if (hasSupabaseConfig()) {
    return cancelWithSupabase(input);
  }
  return cancelWithMemory(input);
}

export async function confirmHelpRequestForElder(input: {
  id: string;
  elderId: string;
  rating?: number | null;
}): Promise<{
  record: HelpRequestRecord;
  storeMode: "supabase" | "memory";
  points: AwardPointsResult;
  activityLogged: boolean;
}> {
  const rating = normalizeElderRating(input.rating);
  if (hasSupabaseConfig()) {
    return confirmWithSupabase({ ...input, rating });
  }
  return confirmWithMemory({ ...input, rating });
}

/**
 * Memory-mode helper so local demos can advance volunteer status
 * before the volunteer app exists.
 */
export async function simulateVolunteerTransition(input: {
  id: string;
  elderId: string;
  action: "accept" | "volunteer_complete";
  volunteerName?: string;
}): Promise<{ record: HelpRequestRecord; storeMode: "memory" }> {
  if (hasSupabaseConfig()) {
    throw new Error("SIMULATE_MEMORY_ONLY");
  }
  const state = getMemoryHelpState();
  const current = state.requests.get(input.id);
  if (!current || current.elderId !== input.elderId) {
    throw new Error("HELP_REQUEST_NOT_FOUND");
  }

  const now = new Date().toISOString();
  let next: HelpRequestRecord;
  if (input.action === "accept") {
    if (current.status !== "pending") {
      throw new Error("HELP_REQUEST_NOT_PENDING");
    }
    next = {
      ...current,
      status: "accepted",
      volunteerId: current.volunteerId ?? randomUUID(),
      volunteerName: input.volunteerName?.trim() || "測試義工",
      volunteerPhone: current.volunteerPhone,
      acceptedAt: now,
    };
  } else {
    if (current.status !== "accepted") {
      throw new Error("HELP_REQUEST_NOT_ACCEPTED");
    }
    next = {
      ...current,
      completedAt: now,
      volunteerName:
        input.volunteerName?.trim() || current.volunteerName || "測試義工",
    };
  }

  state.requests.set(input.id, next);
  notifyMemoryListeners();
  return { record: next, storeMode: "memory" };
}

function emptyTimestamps(): Pick<
  HelpRequestRecord,
  | "volunteerId"
  | "volunteerName"
  | "volunteerPhone"
  | "acceptedAt"
  | "completedAt"
  | "cancelledAt"
  | "elderConfirmedAt"
> {
  return {
    volunteerId: null,
    volunteerName: null,
    volunteerPhone: null,
    acceptedAt: null,
    completedAt: null,
    cancelledAt: null,
    elderConfirmedAt: null,
  };
}

async function createWithMemory(
  input: CreateHelpRequestInput,
): Promise<{ record: HelpRequestRecord; storeMode: "memory" }> {
  const state = getMemoryHelpState();
  const id = randomUUID();
  const audioPath = `memory/${input.elderId}/${id}.${input.extension}`;
  state.files.set(audioPath, input.audioBytes);

  const record: HelpRequestRecord = {
    id,
    elderId: input.elderId,
    audioPath,
    status: "pending",
    latitude: null,
    longitude: null,
    meetingType: input.meetingType,
    meetingPlace: input.meetingPlace,
    createdAt: new Date().toISOString(),
    ...emptyTimestamps(),
    transcript: input.transcript,
  };
  state.requests.set(id, record);
  notifyMemoryListeners();
  return { record, storeMode: "memory" };
}

async function createWithSupabase(
  input: CreateHelpRequestInput,
): Promise<{ record: HelpRequestRecord; storeMode: "supabase" }> {
  const supabase = createSupabaseServiceClient();
  const objectPath = `${input.elderId}/${randomUUID()}.${input.extension}`;
  const contentType = input.mimeType || guessContentType(input.extension);

  const { error: uploadError } = await supabase.storage
    .from(VOICE_BUCKET)
    .upload(objectPath, input.audioBytes, {
      contentType,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(uploadError.message);
  }

  // Store object path only (bucket is selected at read/sign time).
  const audioPath = objectPath;

  const { data, error } = await supabase
    .from("help_requests")
    .insert({
      elder_id: input.elderId,
      audio_path: audioPath,
      status: "pending",
      meeting_type: input.meetingType,
      meeting_place: input.meetingPlace,
      transcript: input.transcript,
      latitude: null,
      longitude: null,
    })
    .select(HELP_REQUEST_SELECT)
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "HELP_REQUEST_INSERT_FAILED");
  }

  return {
    storeMode: "supabase",
    record: mapRow(data, null, null),
  };
}

async function listWithSupabase(elderId: string): Promise<HelpRequestRecord[]> {
  const supabase = createSupabaseServiceClient();
  const { data, error } = await supabase
    .from("help_requests")
    .select(`${HELP_REQUEST_SELECT}, volunteers(name, phone)`)
    .eq("elder_id", elderId)
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => {
    const volunteer = readVolunteerJoin(row.volunteers);
    return mapRow(row, volunteer.name, volunteer.phone);
  });
}

async function getOneWithSupabase(
  id: string,
  elderId: string,
): Promise<HelpRequestRecord | null> {
  const supabase = createSupabaseServiceClient();
  const { data, error } = await supabase
    .from("help_requests")
    .select(`${HELP_REQUEST_SELECT}, volunteers(name, phone)`)
    .eq("id", id)
    .eq("elder_id", elderId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;
  const volunteer = readVolunteerJoin(data.volunteers);
  return mapRow(data, volunteer.name, volunteer.phone);
}

async function cancelWithMemory(input: {
  id: string;
  elderId: string;
}): Promise<{ record: HelpRequestRecord; storeMode: "memory" }> {
  const state = getMemoryHelpState();
  const current = state.requests.get(input.id);
  if (!current || current.elderId !== input.elderId) {
    throw new Error("HELP_REQUEST_NOT_FOUND");
  }
  if (!canElderCancelHelpRequest(current)) {
    throw new Error("HELP_REQUEST_NOT_CANCELLABLE");
  }
  const next: HelpRequestRecord = {
    ...current,
    status: "cancelled",
    cancelledAt: new Date().toISOString(),
  };
  state.requests.set(input.id, next);
  notifyMemoryListeners();
  return { record: next, storeMode: "memory" };
}

async function cancelWithSupabase(input: {
  id: string;
  elderId: string;
}): Promise<{ record: HelpRequestRecord; storeMode: "supabase" }> {
  const supabase = createSupabaseServiceClient();
  const cancelledAt = new Date().toISOString();
  const existing = await getOneWithSupabase(input.id, input.elderId);
  if (!existing) throw new Error("HELP_REQUEST_NOT_FOUND");
  if (!canElderCancelHelpRequest(existing)) {
    throw new Error("HELP_REQUEST_NOT_CANCELLABLE");
  }

  let query = supabase
    .from("help_requests")
    .update({
      status: "cancelled",
      cancelled_at: cancelledAt,
    })
    .eq("id", input.id)
    .eq("elder_id", input.elderId)
    .is("completed_at", null);

  if (existing.status === "pending") {
    query = query.eq("status", "pending");
  } else {
    query = query.eq("status", "accepted");
  }

  const { data, error } = await query.select(HELP_REQUEST_SELECT).maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) throw new Error("HELP_REQUEST_NOT_CANCELLABLE");
  return {
    record: mapRow(data, existing.volunteerName, existing.volunteerPhone),
    storeMode: "supabase",
  };
}

async function confirmWithMemory(input: {
  id: string;
  elderId: string;
  rating: number | null;
}): Promise<{
  record: HelpRequestRecord;
  storeMode: "memory";
  points: AwardPointsResult;
  activityLogged: boolean;
}> {
  const state = getMemoryHelpState();
  const current = state.requests.get(input.id);
  if (!current || current.elderId !== input.elderId) {
    throw new Error("HELP_REQUEST_NOT_FOUND");
  }
  if (
    current.status !== "accepted" ||
    current.completedAt == null ||
    current.elderConfirmedAt != null
  ) {
    throw new Error("HELP_REQUEST_NOT_CONFIRMABLE");
  }
  if (!current.volunteerId || !current.acceptedAt) {
    throw new Error("HELP_REQUEST_MISSING_VOLUNTEER");
  }

  let next: HelpRequestRecord | null = null;
  const result = await confirmHelpRequestWithPoints({
    helpRequestId: current.id,
    elderId: input.elderId,
    volunteerId: current.volunteerId,
    acceptedAt: current.acceptedAt,
    completedAt: current.completedAt,
    rating: input.rating,
    applyLocalConfirm: () => {
      next = {
        ...current,
        status: "completed",
        elderConfirmedAt: new Date().toISOString(),
      };
      state.requests.set(input.id, next);
    },
  });

  if (!next) {
    throw new Error("HELP_REQUEST_CONFIRM_FAILED");
  }

  notifyMemoryListeners();
  return {
    record: next,
    storeMode: "memory",
    points: result.points,
    activityLogged: result.activityLogged,
  };
}

async function confirmWithSupabase(input: {
  id: string;
  elderId: string;
  rating: number | null;
}): Promise<{
  record: HelpRequestRecord;
  storeMode: "supabase";
  points: AwardPointsResult;
  activityLogged: boolean;
}> {
  const existing = await getOneWithSupabase(input.id, input.elderId);
  if (!existing) throw new Error("HELP_REQUEST_NOT_FOUND");
  if (
    existing.status !== "accepted" ||
    existing.completedAt == null ||
    existing.elderConfirmedAt != null ||
    !existing.volunteerId ||
    !existing.acceptedAt
  ) {
    throw new Error("HELP_REQUEST_NOT_CONFIRMABLE");
  }

  const result = await confirmHelpRequestWithPoints({
    helpRequestId: existing.id,
    elderId: input.elderId,
    volunteerId: existing.volunteerId,
    acceptedAt: existing.acceptedAt,
    completedAt: existing.completedAt,
    rating: input.rating,
  });

  return {
    record: {
      ...existing,
      status: "completed",
      elderConfirmedAt: result.elderConfirmedAt,
    },
    storeMode: "supabase",
    points: result.points,
    activityLogged: result.activityLogged,
  };
}

function asMeetingType(value: unknown): HelpMeetingType | null {
  return value === "home" || value === "custom" ? value : null;
}

function readVolunteerJoin(value: unknown): {
  name: string | null;
  phone: string | null;
} {
  const row = Array.isArray(value) ? value[0] : value;
  if (!row || typeof row !== "object") {
    return { name: null, phone: null };
  }
  const record = row as { name?: unknown; phone?: unknown };
  return {
    name: typeof record.name === "string" ? record.name : null,
    phone: typeof record.phone === "string" ? record.phone : null,
  };
}

function mapRow(
  row: Record<string, unknown>,
  volunteerName: string | null,
  volunteerPhone: string | null,
): HelpRequestRecord {
  const meetingPlaceRaw = row.meeting_place;
  return {
    id: row.id as string,
    elderId: row.elder_id as string,
    audioPath: row.audio_path as string,
    status: row.status as HelpRequestStatus,
    latitude: (row.latitude as number | null) ?? null,
    longitude: (row.longitude as number | null) ?? null,
    meetingType: asMeetingType(row.meeting_type),
    meetingPlace:
      typeof meetingPlaceRaw === "string" && meetingPlaceRaw.trim()
        ? meetingPlaceRaw.trim()
        : null,
    volunteerId: (row.volunteer_id as string | null) ?? null,
    volunteerName,
    volunteerPhone,
    createdAt: row.created_at as string,
    acceptedAt: (row.accepted_at as string | null) ?? null,
    completedAt: (row.completed_at as string | null) ?? null,
    cancelledAt: (row.cancelled_at as string | null) ?? null,
    elderConfirmedAt: (row.elder_confirmed_at as string | null) ?? null,
    transcript:
      typeof row.transcript === "string" && row.transcript.trim()
        ? row.transcript.trim()
        : null,
  };
}

function guessContentType(extension: string): string {
  if (extension === "m4a" || extension === "mp4") return "audio/mp4";
  if (extension === "ogg") return "audio/ogg";
  return "audio/webm";
}
