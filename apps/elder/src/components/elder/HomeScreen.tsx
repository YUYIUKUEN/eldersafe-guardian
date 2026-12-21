"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  buildHkTelHref,
  type ElderPublicProfile,
} from "@eldersafe/shared";
import { useRouter } from "@/i18n/navigation";
import { readDeviceKey } from "@/lib/elder/device-storage";
import type { HelpRequestListItem } from "@/lib/elder/help-request-types";
import { BigButton } from "@/components/ui/BigButton";
import { BigText } from "@/components/ui/BigText";
import { Page } from "@/components/ui/Page";
import { ElderSessionGate } from "./ElderSessionGate";

const homePrimaryButtonClassName =
  "flex-1 min-h-[140px] whitespace-normal px-4 text-[26px] font-bold leading-snug";

function HomeContent({ elder }: { elder: ElderPublicProfile }) {
  const t = useTranslations("Elder");
  const tEmergency = useTranslations("Emergency");
  const tRecords = useTranslations("HelpRecords");
  const router = useRouter();
  const [activeEmergency, setActiveEmergency] = useState(false);
  const [openHelp, setOpenHelp] = useState<HelpRequestListItem | null>(null);

  useEffect(() => {
    const deviceKey = readDeviceKey();
    if (!deviceKey) return;
    let cancelled = false;

    async function loadStatus() {
      try {
        const [emergencyRes, helpRes] = await Promise.all([
          fetch("/api/elders/emergencies", {
            headers: { "X-Elder-Device-Key": deviceKey! },
          }),
          fetch("/api/elders/help-requests", {
            headers: { "X-Elder-Device-Key": deviceKey! },
          }),
        ]);
        if (cancelled) return;

        if (emergencyRes.ok) {
          const payload = (await emergencyRes.json()) as {
            emergency?: { status?: string } | null;
          };
          setActiveEmergency(payload.emergency?.status === "active");
        }

        if (helpRes.ok) {
          const payload = (await helpRes.json()) as {
            helpRequests?: HelpRequestListItem[];
          };
          const open = (payload.helpRequests ?? []).find(
            (item) =>
              item.status === "pending" ||
              item.status === "accepted" ||
              item.canConfirm,
          );
          setOpenHelp(open ?? null);
        }
      } catch {
        // Home still works if status lookup fails.
      }
    }

    void loadStatus();
    const timer = window.setInterval(() => {
      void loadStatus();
    }, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const familyTel = buildHkTelHref(elder.emergencyContact.phone);

  return (
    <Page>
      <BigText as="h1" size="title" tone="brand" className="text-center">
        {t("welcome", { name: elder.name })}
      </BigText>

      {activeEmergency ? (
        <section className="flex flex-col gap-3 rounded-3xl border-4 border-emergency bg-emergency-soft px-4 py-5">
          <BigText as="h2" size="title" tone="emergency" className="text-center">
            {t("activeEmergencyTitle")}
          </BigText>
          <BigText className="text-center">{t("activeEmergencyBody")}</BigText>
          <BigButton href="/emergency" variant="emergency">
            {t("openEmergency")}
          </BigButton>
        </section>
      ) : null}

      {openHelp ? (
        <section className="flex flex-col gap-3 rounded-3xl border-4 border-assist bg-assist-soft px-4 py-5">
          <BigText as="h2" size="caption" tone="assist" className="text-center">
            {openHelp.canConfirm
              ? tRecords("status.volunteerDone", {
                  name: openHelp.volunteerName ?? tRecords("volunteerFallback"),
                })
              : openHelp.status === "accepted"
                ? tRecords("status.accepted", {
                    name:
                      openHelp.volunteerName ?? tRecords("volunteerFallback"),
                  })
                : t("openHelpPending")}
          </BigText>
          <BigButton href={`/assist/status/${openHelp.id}`} variant="assist">
            {t("openHelpStatus")}
          </BigButton>
        </section>
      ) : null}

      <section className="flex flex-1 flex-col gap-4 pb-2">
        <div className="flex flex-1 flex-col gap-2">
          <BigButton
            variant="emergency"
            className={homePrimaryButtonClassName}
            onClick={() => router.push("/emergency")}
          >
            {t("emergencyHelp")}
          </BigButton>
          <p className="text-center text-[20px] font-bold leading-snug text-emergency">
            {activeEmergency ? t("emergencyStillActiveTap") : tEmergency("tapHint")}
          </p>
        </div>
        <BigButton
          href="/assist"
          variant="assist"
          className={homePrimaryButtonClassName}
        >
          {t("needCompany")}
        </BigButton>
        {familyTel ? (
          <BigButton href={familyTel} variant="neutral">
            {t("callFamily", { name: elder.emergencyContact.name })}
          </BigButton>
        ) : null}
        <BigButton
          href="/profile"
          variant="neutral"
          className="min-h-[72px] text-[22px] underline underline-offset-4"
        >
          {t("editProfile")}
        </BigButton>
        <button
          type="button"
          className="min-h-[72px] w-full text-center text-[22px] font-bold text-brand underline underline-offset-4 focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          onClick={() => router.push("/records")}
        >
          {t("myRecordsLink")}
        </button>
      </section>
    </Page>
  );
}

export function HomeScreen() {
  return (
    <ElderSessionGate>
      {(elder) => <HomeContent elder={elder} />}
    </ElderSessionGate>
  );
}
