"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { readDeviceKey, clearDeviceKey } from "@/lib/elder/device-storage";
import { useRouter } from "@/i18n/navigation";
import { BigButton } from "@/components/ui/BigButton";
import { BigText } from "@/components/ui/BigText";
import { Page } from "@/components/ui/Page";
import { ConfirmPanel } from "./ConfirmPanel";
import { ElderSessionGate } from "./ElderSessionGate";
import { LocationSharingPanel } from "./LocationSharingPanel";

const COUNTDOWN_SECONDS = 5;
const LOCATION_TIMEOUT_MS = 2_500;

type ContactMethod = "police" | "family";

type FamilyContact = {
  name: string;
  phone: string;
  dialNumber: string | null;
};

type EmergencyPayload = {
  id: string;
  status: "active" | "resolved" | "cancelled";
  policeShareToken: string;
  trackPath: string;
  startedAt: string;
  endedAt: string | null;
  contactMethod: ContactMethod;
};

type Phase =
  | "loading"
  | "confirm"
  | "choose"
  | "countdown"
  | "active"
  | "ended"
  | "error";

function speak(text: string, locale: string) {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = locale === "zh-HK" ? "zh-HK" : "en-US";
  utterance.rate = 0.9;
  window.speechSynthesis.speak(utterance);
}

function vibratePulse() {
  if (typeof navigator !== "undefined" && navigator.vibrate) {
    navigator.vibrate([200, 100, 200]);
  }
}

function numberForMethod(
  method: ContactMethod,
  policeNumber: string | null,
  family: FamilyContact | null,
): string | null {
  if (method === "family") return family?.dialNumber ?? null;
  return policeNumber;
}

function EmergencyContent() {
  const t = useTranslations("Emergency");
  const locale = useLocale();
  const router = useRouter();

  const [phase, setPhase] = useState<Phase>("loading");
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_SECONDS);
  const [emergency, setEmergency] = useState<EmergencyPayload | null>(null);
  const [dialNumber, setDialNumber] = useState<string | null>(null);
  const [familyContact, setFamilyContact] = useState<FamilyContact | null>(null);
  const [contactMethod, setContactMethod] = useState<ContactMethod>("police");
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const [dialOpened, setDialOpened] = useState(false);
  const [lastDialed, setLastDialed] = useState<string | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [creating, setCreating] = useState(false);

  const cancelledRef = useRef(false);
  const firedRef = useRef(false);
  const countdownSpeechKeyRef = useRef<string | null>(null);
  const contactMethodRef = useRef<ContactMethod>("police");
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    contactMethodRef.current = contactMethod;
  }, [contactMethod]);

  useEffect(() => {
    cancelledRef.current = false;
    let ignore = false;

    async function boot() {
      const deviceKey = readDeviceKey();
      if (!deviceKey) {
        router.replace("/onboarding");
        return;
      }

      try {
        const response = await fetch("/api/elders/emergencies", {
          headers: { "X-Elder-Device-Key": deviceKey },
        });
        if (response.status === 401) {
          clearDeviceKey();
          router.replace("/onboarding");
          return;
        }
        const payload = (await response.json()) as {
          emergency?: EmergencyPayload | null;
          dialNumber?: string;
          familyContact?: FamilyContact;
          error?: string;
        };
        if (!response.ok) {
          throw new Error(payload.error ?? "load_failed");
        }
        if (ignore) return;

        if (payload.dialNumber) {
          setDialNumber(payload.dialNumber);
        }
        if (payload.familyContact) {
          setFamilyContact(payload.familyContact);
        }

        if (payload.emergency?.status === "active") {
          setEmergency(payload.emergency);
          setContactMethod(payload.emergency.contactMethod ?? "police");
          setPhase("active");
          return;
        }

        setPhase("confirm");
        setSecondsLeft(COUNTDOWN_SECONDS);
      } catch {
        if (!ignore) {
          setError(t("loadFailed"));
          setPhase("error");
        }
      }
    }

    void boot();
    return () => {
      ignore = true;
      cancelledRef.current = true;
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, [router, t]);

  const chosenNumber = numberForMethod(
    contactMethod,
    dialNumber,
    familyContact,
  );

  useEffect(() => {
    if (
      phase !== "countdown" &&
      phase !== "active" &&
      phase !== "confirm" &&
      phase !== "choose"
    ) {
      void wakeLockRef.current?.release().catch(() => undefined);
      wakeLockRef.current = null;
      return;
    }

    let cancelled = false;
    async function lockScreen() {
      try {
        if (!navigator.wakeLock) return;
        const sentinel = await navigator.wakeLock.request("screen");
        if (cancelled) {
          await sentinel.release();
          return;
        }
        wakeLockRef.current = sentinel;
      } catch {
        // Wake lock is optional; emergency flow must continue.
      }
    }
    void lockScreen();
    return () => {
      cancelled = true;
      void wakeLockRef.current?.release().catch(() => undefined);
      wakeLockRef.current = null;
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== "confirm") return;
    speak(t("speechConfirm"), locale);
    return () => {
      if (typeof window !== "undefined" && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    };
  }, [phase, locale, t]);

  async function readOptionalPosition(): Promise<{
    latitude: number | null;
    longitude: number | null;
  }> {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      return { latitude: null, longitude: null };
    }
    try {
      const position = await new Promise<GeolocationPosition>(
        (resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            maximumAge: 10_000,
            timeout: LOCATION_TIMEOUT_MS,
          });
        },
      );
      return {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      };
    } catch {
      return { latitude: null, longitude: null };
    }
  }

  function openDialer(number: string | null) {
    if (!number) return;
    setDialOpened(true);
    setLastDialed(number);
    window.location.href = `tel:${number}`;
  }

  async function triggerEmergency() {
    if (cancelledRef.current) return;

    const deviceKey = readDeviceKey();
    if (!deviceKey) {
      router.replace("/onboarding");
      return;
    }

    speak(t("speechCalling"), locale);
    vibratePulse();

    const method = contactMethodRef.current;
    // Dial immediately. GPS and the server must not delay the call.
    openDialer(numberForMethod(method, dialNumber, familyContact));

    setCreating(true);
    const coords = await readOptionalPosition();
    if (cancelledRef.current) return;

    try {
      const response = await fetch("/api/elders/emergencies", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Elder-Device-Key": deviceKey,
        },
        body: JSON.stringify({ ...coords, contactMethod: method }),
      });

      if (response.status === 401) {
        clearDeviceKey();
        router.replace("/onboarding");
        return;
      }

      const payload = (await response.json()) as {
        emergency?: EmergencyPayload;
        dialNumber?: string;
        familyContact?: FamilyContact;
        error?: string;
      };

      if (!response.ok || !payload.emergency) {
        throw new Error(payload.error ?? "create_failed");
      }

      if (cancelledRef.current) return;

      setEmergency(payload.emergency);
      setDialNumber(payload.dialNumber ?? dialNumber);
      if (payload.familyContact) setFamilyContact(payload.familyContact);
      setPhase("active");
    } catch {
      if (!cancelledRef.current) {
        setError(t("createFailed"));
        setPhase("error");
      }
    } finally {
      setCreating(false);
    }
  }

  useEffect(() => {
    if (phase !== "countdown") return;

    const numberLabel = chosenNumber ?? dialNumber ?? "999";
    const speechKey = `start-${locale}-${numberLabel}-${contactMethod}`;
    if (countdownSpeechKeyRef.current !== speechKey) {
      countdownSpeechKeyRef.current = speechKey;
      speak(t("speechStart", { number: numberLabel }), locale);
      vibratePulse();
    }

    if (secondsLeft <= 0) {
      if (!firedRef.current) {
        firedRef.current = true;
        void triggerEmergency();
      }
      return;
    }

    speak(
      t("speechCountdown", { seconds: secondsLeft, number: numberLabel }),
      locale,
    );
    vibratePulse();

    const timer = window.setTimeout(() => {
      setSecondsLeft((value) => value - 1);
    }, 1000);

    return () => {
      window.clearTimeout(timer);
    };
    // Countdown is driven by phase and secondsLeft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, secondsLeft, locale, t, chosenNumber, contactMethod, dialNumber]);

  function startCountdown(method: ContactMethod) {
    if (method === "family" && !familyContact?.dialNumber) {
      setError(t("familyUnavailable"));
      return;
    }
    cancelledRef.current = false;
    firedRef.current = false;
    countdownSpeechKeyRef.current = null;
    setError(null);
    setContactMethod(method);
    setSecondsLeft(COUNTDOWN_SECONDS);
    setPhase("countdown");
  }

  function cancelCountdown() {
    cancelledRef.current = true;
    firedRef.current = true;
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate(0);
    }
    setPhase("choose");
    setSecondsLeft(COUNTDOWN_SECONDS);
  }

  async function endEmergency() {
    if (!emergency) return;
    const deviceKey = readDeviceKey();
    if (!deviceKey) {
      router.replace("/onboarding");
      return;
    }

    setEnding(true);
    try {
      const response = await fetch(
        `/api/elders/emergencies/${emergency.id}/end`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Elder-Device-Key": deviceKey,
          },
          body: JSON.stringify({ status: "resolved" }),
        },
      );
      if (response.status === 401) {
        clearDeviceKey();
        router.replace("/onboarding");
        return;
      }
      if (!response.ok && response.status !== 409) {
        throw new Error("end_failed");
      }
      setEmergency((current) =>
        current ? { ...current, status: "resolved" } : current,
      );
      setPhase("ended");
      setConfirmEnd(false);
      speak(t("speechEnded"), locale);
    } catch {
      setError(t("endFailed"));
    } finally {
      setEnding(false);
    }
  }

  const policeHref = dialNumber ? `tel:${dialNumber}` : null;
  const familyHref = familyContact?.dialNumber
    ? `tel:${familyContact.dialNumber}`
    : null;
  const chosenHref = chosenNumber ? `tel:${chosenNumber}` : policeHref;

  if (phase === "loading") {
    return (
      <Page hideLanguageSwitcher>
        <BigText tone="muted">{t("loading")}</BigText>
      </Page>
    );
  }

  if (phase === "confirm") {
    return (
      <Page backHref="/">
        <BigText as="h1" size="title" tone="emergency" className="text-center">
          {t("confirmTitle")}
        </BigText>
        <BigText className="text-center">{t("confirmBody")}</BigText>
        <BigText className="text-center" tone="muted">
          {t("confirmFamilyHint")}
        </BigText>
        <section className="flex flex-1 flex-col gap-4 pb-2">
          <BigButton
            variant="emergency"
            className="min-h-[140px] whitespace-normal px-4 text-[26px] font-bold leading-snug"
            onClick={() => {
              firedRef.current = false;
              cancelledRef.current = false;
              setPhase("choose");
            }}
          >
            {t("confirmYes")}
          </BigButton>
          <BigButton
            variant="neutral"
            className="min-h-[140px] whitespace-normal px-4 text-[26px] font-bold leading-snug"
            onClick={() => router.replace("/")}
          >
            {t("confirmNo")}
          </BigButton>
        </section>
      </Page>
    );
  }

  if (phase === "choose") {
    return (
      <Page backHref="/">
        <BigText as="h1" size="title" tone="emergency" className="text-center">
          {t("chooseTitle")}
        </BigText>
        <BigText className="text-center">{t("chooseBody")}</BigText>
        {error ? (
          <p role="alert" className="text-[22px] font-bold text-emergency">
            {error}
          </p>
        ) : null}
        <section className="flex flex-1 flex-col gap-4 pb-2">
          <BigButton
            variant="assist"
            className="min-h-[120px] whitespace-normal text-[26px] leading-snug"
            disabled={!familyContact?.dialNumber}
            onClick={() => startCountdown("family")}
          >
            {familyContact?.name
              ? t("chooseFamily", { name: familyContact.name })
              : t("chooseFamilyFallback")}
          </BigButton>
          <BigText className="text-center" tone="muted">
            {t("chooseFamilyHint")}
          </BigText>
          <BigButton
            variant="emergency"
            className="min-h-[120px] whitespace-normal text-[26px] leading-snug"
            onClick={() => startCountdown("police")}
          >
            {t("choosePolice", { number: dialNumber ?? "999" })}
          </BigButton>
          <BigText className="text-center" tone="muted">
            {t("choosePoliceHint")}
          </BigText>
        </section>
      </Page>
    );
  }

  if (phase === "countdown") {
    const numberLabel = chosenNumber ?? dialNumber ?? "999";
    return (
      <div className="flex min-h-full flex-1 flex-col bg-emergency px-4 py-6 text-emergency-fg">
        <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
          <p className="text-[28px] font-bold leading-tight">
            {contactMethod === "family"
              ? t("countdownFamilyTitle", {
                  name: familyContact?.name ?? t("familyFallback"),
                })
              : t("countdownTitle", { number: numberLabel })}
          </p>
          <p
            aria-live="assertive"
            className="text-[120px] font-bold leading-none tracking-tight"
          >
            {secondsLeft}
          </p>
          <p className="px-2 text-[24px] font-bold leading-snug">
            {t("countdownHint")}
          </p>
        </div>
        <BigButton
          variant="neutral"
          className="min-h-[120px] !border-white !bg-white !text-[32px] !text-emergency"
          onClick={cancelCountdown}
        >
          {t("cancel")}
        </BigButton>
      </div>
    );
  }

  if (phase === "error") {
    return (
      <Page backHref="/">
        <p role="alert" className="text-[22px] font-bold text-emergency">
          {error ?? t("createFailed")}
        </p>
        <BigText>{t("stillCallHint")}</BigText>
        {chosenHref ? (
          <BigButton href={chosenHref} variant="emergency">
            {contactMethod === "family"
              ? familyContact?.name
                ? t("callFamilyAgain", { name: familyContact.name })
                : t("callFamilyAgainFallback")
              : t("callNow", { number: dialNumber ?? "" })}
          </BigButton>
        ) : null}
        {contactMethod === "family" && policeHref ? (
          <BigButton href={policeHref} variant="emergencySoft">
            {t("callPoliceAgain", { number: dialNumber ?? "999" })}
          </BigButton>
        ) : null}
        {contactMethod === "police" && familyHref ? (
          <BigButton href={familyHref} variant="assist">
            {familyContact?.name
              ? t("callFamilyAgain", { name: familyContact.name })
              : t("callFamilyAgainFallback")}
          </BigButton>
        ) : null}
        <BigButton
          variant="assist"
          disabled={creating}
          onClick={() => {
            firedRef.current = true;
            cancelledRef.current = false;
            setError(null);
            void triggerEmergency();
          }}
        >
          {creating ? t("retrying") : t("retryCreate")}
        </BigButton>
        <BigButton href="/" variant="neutral">
          {t("backHome")}
        </BigButton>
      </Page>
    );
  }

  const isActive = phase === "active" && emergency?.status === "active";

  return (
    <Page hideLanguageSwitcher className="bg-emergency-soft">
      <BigText as="h1" size="title" tone="emergency" className="text-center">
        {phase === "ended" ? t("endedTitle") : t("activeTitle")}
      </BigText>

      {isActive ? (
        <p className="text-center text-[26px] font-bold leading-snug text-emergency">
          {emergency?.contactMethod === "family"
            ? t("activeFamily", {
                name: familyContact?.name ?? t("familyFallback"),
              })
            : t("activePolice")}
        </p>
      ) : null}

      {isActive ? (
        <p className="text-center text-[26px] font-bold leading-snug text-emergency">
          {t("pressCall")}
        </p>
      ) : null}

      {dialOpened && lastDialed ? (
        <BigText className="text-center" tone="muted">
          {t("dialHint", { number: lastDialed })}
        </BigText>
      ) : null}

      {isActive ? (
        <section className="flex flex-col gap-3">
          <BigButton
            variant="assist"
            className="min-h-[88px] whitespace-normal text-[24px] leading-snug"
            disabled={!familyContact?.dialNumber}
            onClick={() => openDialer(familyContact?.dialNumber ?? null)}
          >
            {familyContact?.name
              ? t("callFamilyAgain", { name: familyContact.name })
              : t("callFamilyAgainFallback")}
          </BigButton>
          <BigButton
            variant="emergency"
            className="min-h-[88px] whitespace-normal text-[24px] leading-snug"
            onClick={() => openDialer(dialNumber)}
          >
            {t("callPoliceAgain", { number: dialNumber ?? "999" })}
          </BigButton>
        </section>
      ) : null}

      {emergency ? (
        <LocationSharingPanel
          emergencyId={emergency.id}
          active={isActive}
        />
      ) : null}

      {error ? (
        <p role="alert" className="text-[22px] font-bold text-emergency">
          {error}
        </p>
      ) : null}

      {isActive ? (
        confirmEnd ? (
          <ConfirmPanel
            title={t("confirmSafeTitle")}
            body={t("confirmSafeBody")}
            confirmLabel={ending ? t("ending") : t("confirmSafeYes")}
            cancelLabel={t("confirmSafeNo")}
            confirmVariant="assist"
            busy={ending}
            onConfirm={() => void endEmergency()}
            onCancel={() => setConfirmEnd(false)}
          />
        ) : (
          <BigButton
            variant="assist"
            className="min-h-[110px] text-[28px]"
            disabled={ending}
            onClick={() => setConfirmEnd(true)}
          >
            {t("imSafe")}
          </BigButton>
        )
      ) : (
        <BigButton href="/" variant="assist">
          {t("backHome")}
        </BigButton>
      )}
    </Page>
  );
}

export function EmergencyScreen() {
  return (
    <ElderSessionGate>
      {() => <EmergencyContent />}
    </ElderSessionGate>
  );
}
