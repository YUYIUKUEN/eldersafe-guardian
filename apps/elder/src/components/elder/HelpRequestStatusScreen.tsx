"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { readDeviceKey, clearDeviceKey } from "@/lib/elder/device-storage";
import type { HelpRequestListItem } from "@/lib/elder/help-request-types";
import { useRouter } from "@/i18n/navigation";
import { BigButton } from "@/components/ui/BigButton";
import { BigText } from "@/components/ui/BigText";
import { Page } from "@/components/ui/Page";
import { buildHkTelHref } from "@eldersafe/shared";
import { ConfirmCompletePanel } from "./ConfirmCompletePanel";
import { ConfirmPanel } from "./ConfirmPanel";

const POLL_MS = 4_000;

export function HelpRequestStatusScreen({ id }: { id: string }) {
  const t = useTranslations("VoiceAssist");
  const tRecords = useTranslations("HelpRecords");
  const tElder = useTranslations("Elder");
  const router = useRouter();
  const [item, setItem] = useState<HelpRequestListItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const loadSeqRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;

    async function load() {
      const deviceKey = readDeviceKey();
      if (!deviceKey) {
        router.replace("/onboarding");
        return;
      }

      // Polls must not invalidate a cancel/confirm reload that started later.
      const seq = loadSeqRef.current;
      try {
        const response = await fetch(`/api/elders/help-requests/${id}`, {
          headers: { "X-Elder-Device-Key": deviceKey },
        });
        if (response.status === 401) {
          clearDeviceKey();
          router.replace("/onboarding");
          return;
        }
        const payload = (await response.json()) as {
          helpRequest?: HelpRequestListItem;
          error?: string;
        };
        if (!response.ok || !payload.helpRequest) {
          throw new Error(payload.error ?? "not_found");
        }
        if (!cancelled && seq === loadSeqRef.current) {
          setItem(payload.helpRequest);
          setError(null);
        }
      } catch {
        if (!cancelled && seq === loadSeqRef.current) {
          setError(t("statusLoadFailed"));
        }
      }
    }

    void load();
    timer = window.setInterval(() => {
      void load();
    }, POLL_MS);

    return () => {
      cancelled = true;
      if (timer != null) window.clearInterval(timer);
    };
  }, [id, router, t]);

  async function cancelRequest() {
    const deviceKey = readDeviceKey();
    if (!deviceKey) {
      router.replace("/onboarding");
      return;
    }
    setBusy(true);
    loadSeqRef.current += 1;
    try {
      const response = await fetch(`/api/elders/help-requests/${id}/cancel`, {
        method: "POST",
        headers: { "X-Elder-Device-Key": deviceKey },
      });
      const payload = (await response.json()) as {
        helpRequest?: { status?: string; cancelledAt?: string | null };
        error?: string;
      };
      if (!response.ok) throw new Error(payload.error ?? "cancel_failed");
      setItem((current) =>
        current
          ? {
              ...current,
              status: "cancelled",
              cancelledAt:
                payload.helpRequest?.cancelledAt ?? new Date().toISOString(),
              canCancel: false,
              canConfirm: false,
              awaitingElderConfirm: false,
            }
          : current,
      );
      setConfirmCancel(false);
      await reloadItem(deviceKey);
      setError(null);
    } catch {
      setError(tRecords("cancelFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function reloadItem(deviceKey: string) {
    const seq = ++loadSeqRef.current;
    const response = await fetch(`/api/elders/help-requests/${id}`, {
      headers: { "X-Elder-Device-Key": deviceKey },
    });
    if (response.status === 401) {
      clearDeviceKey();
      router.replace("/onboarding");
      return;
    }
    const payload = (await response.json()) as {
      helpRequest?: HelpRequestListItem;
      error?: string;
    };
    if (!response.ok || !payload.helpRequest) {
      throw new Error(payload.error ?? "not_found");
    }
    if (seq === loadSeqRef.current) {
      setItem(payload.helpRequest);
    }
  }

  async function confirmRequest(rating: number | null) {
    const deviceKey = readDeviceKey();
    if (!deviceKey) {
      router.replace("/onboarding");
      return;
    }
    setBusy(true);
    setError(null);
    loadSeqRef.current += 1;
    try {
      const response = await fetch(`/api/elders/help-requests/${id}/confirm`, {
        method: "POST",
        headers: {
          "X-Elder-Device-Key": deviceKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ rating }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        if (payload.error === "not_confirmable") {
          setError(tRecords("alreadyConfirmed"));
          await reloadItem(deviceKey);
          return;
        }
        throw new Error(payload.error ?? "confirm_failed");
      }
      await reloadItem(deviceKey);
    } catch {
      setError(tRecords("confirmFailed"));
    } finally {
      setBusy(false);
    }
  }

  const volunteerTel = item?.volunteerPhone
    ? buildHkTelHref(item.volunteerPhone)
    : null;

  const meetingSummary = !item?.meetingPlace
    ? null
    : item.meetingType === "custom"
      ? t("meetingSummaryCustom", { place: item.meetingPlace })
      : t("meetingSummaryHome", { place: item.meetingPlace });

  const statusText = !item
    ? null
    : item.status === "pending"
      ? tRecords("status.pending")
      : item.status === "cancelled"
        ? tRecords("status.cancelled")
        : item.status === "completed"
          ? tRecords("status.completed")
          : item.awaitingElderConfirm
            ? tRecords("status.volunteerDone", {
                name: item.volunteerName ?? tRecords("volunteerFallback"),
              })
            : tRecords("status.accepted", {
                name: item.volunteerName ?? tRecords("volunteerFallback"),
              });

  return (
    <Page backHref="/records">
      <BigText as="h1" size="title" tone="brand" className="text-center">
        {t("statusTitle")}
      </BigText>

      {!item && !error ? (
        <BigText className="text-center" tone="muted">
          {tElder("checkingDevice")}
        </BigText>
      ) : null}

      {error ? (
        <p role="alert" className="text-[22px] font-bold text-emergency">
          {error}
        </p>
      ) : null}

      {item ? (
        <section className="flex flex-1 flex-col gap-5">
          <div className="text-center">
            <BigText size="title" tone="assist">
              {statusText}
            </BigText>
            <BigText tone="muted">
              {item.status === "cancelled"
                ? t("statusCancelledHint")
                : item.status === "completed"
                  ? t("statusCompletedHint")
                  : t("statusHint")}
            </BigText>
            {item.status === "pending" ? (
              <BigText className="mt-3 text-center">{t("waitingHint")}</BigText>
            ) : null}
            {meetingSummary ? (
              <BigText className="mt-3 text-center">{meetingSummary}</BigText>
            ) : null}
          </div>

          {item.transcript ? (
            <div className="rounded-2xl border-2 border-border bg-surface px-4 py-4">
              <BigText size="caption" tone="assist" className="mb-2 text-center">
                {t("speechReviewLabel")}
              </BigText>
              <BigText className="text-center">{item.transcript}</BigText>
            </div>
          ) : null}

          {volunteerTel && item.volunteerName ? (
            <BigButton href={volunteerTel} variant="assist">
              {tRecords("callVolunteer", { name: item.volunteerName })}
            </BigButton>
          ) : null}

          {item.canConfirm ? (
            <ConfirmCompletePanel
              busy={busy}
              onConfirm={(rating) => confirmRequest(rating)}
            />
          ) : null}

          {item.canCancel ? (
            confirmCancel ? (
              <ConfirmPanel
                title={tRecords("confirmCancelTitle")}
                body={tRecords("confirmCancelBody")}
                confirmLabel={
                  busy ? tRecords("cancelling") : tRecords("confirmCancelYes")
                }
                cancelLabel={tRecords("confirmCancelNo")}
                busy={busy}
                onConfirm={() => void cancelRequest()}
                onCancel={() => setConfirmCancel(false)}
              />
            ) : (
              <BigButton
                variant="emergencySoft"
                disabled={busy}
                onClick={() => setConfirmCancel(true)}
              >
                {tRecords("cancelRequest")}
              </BigButton>
            )
          ) : null}

          <BigButton href="/records" variant="assist">
            {tRecords("backToRecords")}
          </BigButton>
        </section>
      ) : null}
    </Page>
  );
}
