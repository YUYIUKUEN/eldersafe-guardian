"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { buildHkTelHref } from "@eldersafe/shared";
import { BigButton } from "@/components/ui/BigButton";
import { BigText } from "@/components/ui/BigText";
import { Page } from "@/components/ui/Page";
import {
  PoliceTrackMap,
  type TrackLocationPoint,
} from "./PoliceTrackMap";

const POLL_MS = 8_000;

type TrackPayload = {
  emergency: {
    id: string;
    status: "active" | "resolved" | "cancelled";
    startedAt: string;
  };
  elder: {
    name: string;
    age: number;
    address: string;
    phone?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
  };
  locations: TrackLocationPoint[];
};

function formatWhen(iso: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale === "zh-HK" ? "zh-HK" : "en-HK", {
      dateStyle: "medium",
      timeStyle: "medium",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function PoliceTrackScreen({ token }: { token: string }) {
  const t = useTranslations("PoliceTrack");
  const locale = useLocale();
  const [payload, setPayload] = useState<TrackPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;

    async function load() {
      try {
        const response = await fetch(`/api/public/track/${token}`);
        const body = (await response.json()) as TrackPayload & {
          error?: string;
        };
        if (!response.ok) {
          throw new Error(body.error ?? "not_found");
        }
        if (!cancelled) {
          setPayload(body);
          setError(null);
        }
      } catch {
        if (!cancelled) {
          setError(t("notFound"));
          setPayload(null);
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
  }, [token, t]);

  const lastLocation = payload?.locations.at(-1) ?? null;
  const elderTel = payload?.elder.phone
    ? buildHkTelHref(payload.elder.phone)
    : null;
  const familyTel = payload?.elder.emergencyContactPhone
    ? buildHkTelHref(payload.elder.emergencyContactPhone)
    : null;
  const mapsHref = lastLocation
    ? `https://www.google.com/maps?q=${lastLocation.latitude},${lastLocation.longitude}`
    : null;

  return (
    <Page hideLanguageSwitcher>
      <BigText as="h1" size="title" tone="emergency" className="text-center">
        {t("title")}
      </BigText>

      {!payload && !error ? (
        <BigText className="text-center" tone="muted">
          {t("loading")}
        </BigText>
      ) : null}

      {error ? (
        <p role="alert" className="text-[22px] font-bold text-emergency">
          {error}
        </p>
      ) : null}

      {payload ? (
        <section className="flex flex-1 flex-col gap-5">
          <div className="flex flex-col gap-2">
            <BigText size="caption">{t("name")}</BigText>
            <BigText size="title">{payload.elder.name}</BigText>
            <BigText>
              {t("age", { age: payload.elder.age })}
            </BigText>
            <BigText size="caption">{t("address")}</BigText>
            <BigText>{payload.elder.address}</BigText>
            {payload.elder.phone ? (
              <>
                <BigText size="caption">{t("phone")}</BigText>
                <BigText>{payload.elder.phone}</BigText>
              </>
            ) : null}
            {payload.elder.emergencyContactName ? (
              <>
                <BigText size="caption">{t("emergencyContact")}</BigText>
                <BigText>
                  {payload.elder.emergencyContactName}
                  {payload.elder.emergencyContactPhone
                    ? ` · ${payload.elder.emergencyContactPhone}`
                    : ""}
                </BigText>
              </>
            ) : null}
            <BigText tone="muted">
              {t(`status.${payload.emergency.status}`)}
            </BigText>
            <BigText tone="muted">
              {t("startedAt", {
                when: formatWhen(payload.emergency.startedAt, locale),
              })}
            </BigText>
            {lastLocation ? (
              <BigText tone="muted">
                {t("lastLocationAt", {
                  when: formatWhen(lastLocation.recordedAt, locale),
                })}
              </BigText>
            ) : null}
          </div>

          {elderTel ? (
            <BigButton href={elderTel} variant="emergency">
              {t("callElder")}
            </BigButton>
          ) : null}
          {familyTel ? (
            <BigButton href={familyTel} variant="assist">
              {t("callFamily")}
            </BigButton>
          ) : null}
          {mapsHref ? (
            <BigButton href={mapsHref} variant="neutral">
              {t("openMaps")}
            </BigButton>
          ) : null}

          <PoliceTrackMap
            locations={payload.locations}
            emptyLabel={t("waitingLocation")}
          />
        </section>
      ) : null}
    </Page>
  );
}
