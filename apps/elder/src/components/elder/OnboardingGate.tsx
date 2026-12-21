"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { fetchElderSession } from "@/lib/elder/api-client";
import { clearDeviceKey, readDeviceKey } from "@/lib/elder/device-storage";
import { useRouter } from "@/i18n/navigation";
import { BigButton } from "@/components/ui/BigButton";
import { BigText } from "@/components/ui/BigText";
import { Page } from "@/components/ui/Page";

/** If a valid device key already exists, skip onboarding and go home. */
export function OnboardingGate({ children }: { children: React.ReactNode }) {
  const t = useTranslations("Elder");
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  const retry = useCallback(() => {
    setFailed(false);
    setReady(false);
    setRetryTick((value) => value + 1);
  }, []);

  useEffect(() => {
    let active = true;

    async function run() {
      const key = readDeviceKey();
      if (!key) {
        if (active) setReady(true);
        return;
      }

      try {
        const session = await fetchElderSession(key);
        if (!active) return;
        if (session) {
          router.replace("/");
          return;
        }
        clearDeviceKey();
      } catch {
        if (!active) return;
        // Keep the saved key. A slow network must not force a new registration.
        setFailed(true);
        return;
      }

      if (active) setReady(true);
    }

    void run();
    return () => {
      active = false;
    };
  }, [retryTick, router]);

  if (failed) {
    return (
      <Page hideLanguageSwitcher>
        <BigText as="h1" size="title" tone="brand" className="text-center">
          {t("sessionCheckFailedTitle")}
        </BigText>
        <BigText>{t("sessionCheckFailed")}</BigText>
        <BigButton variant="assist" onClick={retry}>
          {t("retrySession")}
        </BigButton>
      </Page>
    );
  }

  if (!ready) {
    return (
      <Page hideLanguageSwitcher>
        <BigText tone="muted">{t("checkingDevice")}</BigText>
      </Page>
    );
  }

  return <>{children}</>;
}
