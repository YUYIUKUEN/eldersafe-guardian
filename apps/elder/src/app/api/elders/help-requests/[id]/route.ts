import {
  ElderActivityAction,
  isUuid,
  jsonSafeError,
  toSafeErrorCode,
} from "@eldersafe/shared";
import { getHelpRequestForElder } from "@/lib/elder/help-requests";
import { canElderCancelHelpRequest } from "@/lib/elder/help-request-types";
import { resolveElderFromRequest } from "@/lib/elder/request-auth";
import { getElderStore } from "@/lib/elder/store";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return Response.json({ error: "invalid_id" }, { status: 400 });
  }

  const elder = await resolveElderFromRequest(request);
  const store = getElderStore();

  if (!elder) {
    await store.writeActivity({
      actorType: "system",
      action: ElderActivityAction.sessionFail,
      metadata: { reason: "help_request_get_unauthorized" },
    });
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const { record, storeMode } = await getHelpRequestForElder(id, elder.id);
    if (!record) {
      return Response.json({ error: "not_found" }, { status: 404 });
    }

    const awaitingElderConfirm =
      record.status === "accepted" &&
      record.completedAt != null &&
      record.elderConfirmedAt == null;

    await store.writeActivity({
      actorType: "elder",
      actorId: elder.id,
      action: ElderActivityAction.helpRequestView,
      targetType: "help_request",
      targetId: record.id,
      metadata: { storeMode, status: record.status },
    });

    return Response.json({
      helpRequest: {
        id: record.id,
        status: record.status,
        volunteerName: record.volunteerName,
        createdAt: record.createdAt,
        acceptedAt: record.acceptedAt,
        completedAt: record.completedAt,
        cancelledAt: record.cancelledAt,
        elderConfirmedAt: record.elderConfirmedAt,
        awaitingElderConfirm,
        canCancel: canElderCancelHelpRequest(record),
        canConfirm: awaitingElderConfirm,
        transcript: record.transcript,
        meetingType: record.meetingType,
        meetingPlace: record.meetingPlace,
      },
      storeMode,
    });
  } catch (error) {
    return jsonSafeError(error, "help_request_get_failed", 500);
  }
}
