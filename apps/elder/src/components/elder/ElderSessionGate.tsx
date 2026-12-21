"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import type { ElderPublicProfile } from "@eldersafe/shared";
import { fetchElderSession } from "@/lib/elder/api-client";
import {
  clearDeviceKey,
  readDeviceKey,
} from "@/lib/elder/device-storage";
import { useRouter } from "@/i18n/navigation";
import { BigButton } from "@/components/ui/BigButton";
import { BigText } from "@/components/ui/BigText";
import { Page } from "@/components/ui/Page";

type ElderSessionGateProps = {
  children: (elder: ElderPublicProfile) => React.ReactNode;
  /** When true, missing/invalid key redirects to onboarding. */
  requireSession?: boolean;
};

/** Survives locale remounts so language switch does not stick on "checking". */
const sessionCache = new Map<string, ElderPublicProfile>();

export function ElderSessionGate({
  children,
  requireSession = true,
}: ElderSessionGateProps) {
  const t = useTranslations("Elder");
  const router = useRouter();
  const [elder, setElder] = useState<ElderPublicProfile | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);

  const retry = useCallback(() => {
    setFailed(false);
    setReady(false);
    setConfirmReset(false);
    setRetryTick((value) => value + 1);
  }, []);

  useEffect(() => {
    let active = true;

    async function goOnboarding() {
      // Prefer next-intl client navigation so we stay on the ngrok host
      // (full-page redirects can bounce to localhost behind tunnels).
      router.replace("/onboarding");
    }

    async function run() {
      const key = readDeviceKey();
      if (!key) {
        if (requireSession) {
          await goOnboarding();
          return;
        }
        if (active) {
          setElder(null);
          setReady(true);
        }
        return;
      }

      const cached = sessionCache.get(key);
      if (cached && active) {
        setElder(cached);
        setReady(true);
      }

      try {
        const session = await fetchElderSession(key);
        if (!active) return;

        if (!session) {
          // Only a real invalid/disabled key should wipe local identity.
          clearDeviceKey();
          sessionCache.delete(key);
          if (requireSession) {
            await goOnboarding();
            return;
          }
          setElder(null);
          setReady(true);
          return;
        }

        sessionCache.set(key, session.elder);
        setElder(session.elder);
        setFailed(false);
        setReady(true);
      } catch {
        if (!active) return;
        // Network / timeout: keep the saved key so the elder is not locked out.
        if (cached) {
          setElder(cached);
          setReady(true);
          return;
        }
        if (requireSession) {
          setFailed(true);
          return;
        }
        setElder(null);
        setReady(true);
      }
    }

    void run();
    return () => {
      active = false;
    };
  }, [requireSession, retryTick, router]);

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
        {confirmReset ? (
          <>
            <BigText tone="emergency">{t("resetDeviceWarning")}</BigText>
            <BigButton
              variant="emergencySoft"
              onClick={() => {
                clearDeviceKey();
                router.replace("/onboarding");
              }}
            >
              {t("confirmResetDevice")}
            </BigButton>
            <BigButton variant="neutral" onClick={() => setConfirmReset(false)}>
              {t("keepMyDetails")}
            </BigButton>
          </>
        ) : (
          <BigButton variant="neutral" onClick={() => setConfirmReset(true)}>
            {t("newPhoneStartAgain")}
          </BigButton>
        )}
      </Page>
    );
  }

  if (!ready || !elder) {
    return (
      <Page hideLanguageSwitcher>
        <BigText tone="muted">{t("checkingDevice")}</BigText>
      </Page>
    );
  }

  return <>{children(elder)}</>;
}
