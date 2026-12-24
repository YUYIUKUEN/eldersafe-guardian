"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import type { ElderPublicProfile, HelpMeetingType } from "@eldersafe/shared";
import { readDeviceKey } from "@/lib/elder/device-storage";
import type { HelpRequestListItem } from "@/lib/elder/help-request-types";
import {
  MAX_RECORDING_SECONDS,
  pickSupportedAudioFormat,
  type PickedAudioFormat,
} from "@/lib/elder/media-recorder";
import {
  clipTranscript,
  isSpeechRecognitionSupported,
  MAX_TRANSCRIPT_CHARS,
  startSpeechCapture,
  type SpeechCaptureHandle,
} from "@/lib/elder/speech-recognition";
import { Link, useRouter } from "@/i18n/navigation";
import { BigButton } from "@/components/ui/BigButton";
import { BigField } from "@/components/ui/BigField";
import { BigText } from "@/components/ui/BigText";
import { Page } from "@/components/ui/Page";
import { BigAudioReview } from "./BigAudioReview";
import { ElderSessionGate } from "./ElderSessionGate";

const MIN_RECORDING_MS = 2_000;

type Phase =
  | "ready"
  | "permissionDenied"
  | "unsupported"
  | "recording"
  | "review"
  | "submitting"
  | "submitted";

function VoiceAssistContent({ elder }: { elder: ElderPublicProfile }) {
  const t = useTranslations("VoiceAssist");
  const router = useRouter();

  const [phase, setPhase] = useState<Phase>("ready");
  const [secondsLeft, setSecondsLeft] = useState(MAX_RECORDING_SECONDS);
  const [error, setError] = useState<string | null>(null);
  const [format, setFormat] = useState<PickedAudioFormat | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [meetingType, setMeetingType] = useState<HelpMeetingType>("home");
  const [transcript, setTranscript] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [speechSupported, setSpeechSupported] = useState(false);
  const [speechHint, setSpeechHint] = useState<string | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [transcribeFailed, setTranscribeFailed] = useState(false);
  const [openRequest, setOpenRequest] = useState<HelpRequestListItem | null>(
    null,
  );
  const [checkingOpen, setCheckingOpen] = useState(true);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const blobRef = useRef<Blob | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const autoStopRef = useRef<number | null>(null);
  const autoSubmitRef = useRef(false);
  const meetingTypeRef = useRef<HelpMeetingType>(meetingType);
  const transcriptRef = useRef("");
  const interimTranscriptRef = useRef("");
  const transcriptEditedRef = useRef(false);
  const transcribeSeqRef = useRef(0);
  const speechRef = useRef<SpeechCaptureHandle | null>(null);
  const recordingStartedAtRef = useRef(0);

  useEffect(() => {
    meetingTypeRef.current = meetingType;
  }, [meetingType]);

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  useEffect(() => {
    let cancelled = false;

    async function checkOpenRequest() {
      await Promise.resolve();
      const deviceKey = readDeviceKey();
      if (!deviceKey) {
        if (!cancelled) setCheckingOpen(false);
        return;
      }
      try {
        const response = await fetch("/api/elders/help-requests", {
          headers: { "X-Elder-Device-Key": deviceKey },
        });
        const payload = (await response.json()) as {
          helpRequests?: HelpRequestListItem[];
        };
        if (cancelled || !response.ok) return;
        const open = (payload.helpRequests ?? []).find(
          (item) =>
            item.status === "pending" ||
            (item.status === "accepted" && !item.elderConfirmedAt),
        );
        setOpenRequest(open ?? null);
      } catch {
        // Allow a new request if the list cannot be loaded.
      } finally {
        if (!cancelled) setCheckingOpen(false);
      }
    }

    void checkOpenRequest();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    return () => {
      speechRef.current?.stop();
      speechRef.current = null;
      if (timerRef.current != null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (autoStopRef.current != null) {
        window.clearTimeout(autoStopRef.current);
        autoStopRef.current = null;
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, []);

  function stopSpeechCapture() {
    speechRef.current?.stop();
    speechRef.current = null;
    const merged = clipTranscript(
      `${transcriptRef.current} ${interimTranscriptRef.current}`,
    );
    if (merged) {
      transcriptRef.current = merged;
      setTranscript(merged);
    }
    interimTranscriptRef.current = "";
    setInterimTranscript("");
  }

  async function transcribeRecordingBlob(): Promise<void> {
    const blob = blobRef.current;
    const picked = format ?? pickSupportedAudioFormat();
    const deviceKey = readDeviceKey();
    const seq = transcribeSeqRef.current + 1;
    transcribeSeqRef.current = seq;
    if (!blob || !picked || !deviceKey) {
      setTranscribing(false);
      setTranscribeFailed(true);
      return;
    }

    setTranscribing(true);
    setTranscribeFailed(false);
    try {
      const body = new FormData();
      body.append(
        "audio",
        new File([blob], `voice.${picked.extension}`, {
          type: blob.type || picked.mimeType || "application/octet-stream",
        }),
      );
      body.append("mimeType", blob.type || picked.mimeType || "");
      body.append("extension", picked.extension);
      const response = await fetch("/api/elders/transcribe", {
        method: "POST",
        headers: { "X-Elder-Device-Key": deviceKey },
        body,
      });
      const payload = (await response.json().catch(() => ({}))) as {
        transcript?: string | null;
      };
      if (seq !== transcribeSeqRef.current) return;
      const spoken = clipTranscript(payload.transcript ?? "");
      if (response.ok && spoken && !transcriptEditedRef.current) {
        transcriptRef.current = spoken;
        setTranscript(spoken);
        setSpeechHint(null);
      } else if (!clipTranscript(transcriptRef.current)) {
        setTranscribeFailed(true);
      }
    } catch {
      if (seq !== transcribeSeqRef.current) return;
      if (!clipTranscript(transcriptRef.current)) {
        setTranscribeFailed(true);
      }
    } finally {
      if (seq === transcribeSeqRef.current) {
        setTranscribing(false);
      }
    }
  }

  function cleanupRecording() {
    if (timerRef.current != null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (autoStopRef.current != null) {
      window.clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
    stopSpeechCapture();
    mediaRecorderRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  function resetBlobPreview() {
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setAudioUrl(null);
    blobRef.current = null;
    chunksRef.current = [];
  }

  async function startRecording() {
    setError(null);
    if (!meetingType) {
      setError(t("meetingRequired"));
      return;
    }

    const picked = format ?? pickSupportedAudioFormat();
    if (!picked) {
      setPhase("unsupported");
      return;
    }
    setFormat(picked);

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (
        name === "NotAllowedError" ||
        name === "PermissionDeniedError" ||
        name === "SecurityError"
      ) {
        setPhase("permissionDenied");
        return;
      }
      setError(t("micError"));
      return;
    }

    streamRef.current = stream;
    chunksRef.current = [];
    resetBlobPreview();
    autoSubmitRef.current = false;
    setTranscript("");
    setInterimTranscript("");
    setSpeechHint(null);
    setTranscribeFailed(false);
    transcriptRef.current = "";
    interimTranscriptRef.current = "";
    transcriptEditedRef.current = false;
    const canSpeech = isSpeechRecognitionSupported();
    setSpeechSupported(canSpeech);

    if (canSpeech) {
      speechRef.current = startSpeechCapture({
        lang: "zh-HK",
        onText: (finalText, interimText) => {
          setTranscript(finalText);
          transcriptRef.current = finalText;
          interimTranscriptRef.current = interimText;
          setInterimTranscript(interimText);
        },
        onError: () => {
          setSpeechHint(t("speechFailed"));
        },
      });
    } else {
      setSpeechHint(t("speechUnsupported"));
    }

    let recorder: MediaRecorder;
    try {
      recorder = picked.mimeType
        ? new MediaRecorder(stream, { mimeType: picked.mimeType })
        : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      setPhase("unsupported");
      return;
    }

    mediaRecorderRef.current = recorder;
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, {
        type: recorder.mimeType || picked.mimeType || "audio/webm",
      });
      blobRef.current = blob;
      const url = URL.createObjectURL(blob);
      if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = url;
      setAudioUrl(url);
      cleanupRecording();

      const elapsed = Date.now() - recordingStartedAtRef.current;
      if (elapsed < MIN_RECORDING_MS || blob.size < 800) {
        autoSubmitRef.current = false;
        resetBlobPreview();
        setError(t("tooShort"));
        setPhase("ready");
        return;
      }

      setPhase(autoSubmitRef.current ? "submitting" : "review");
      void transcribeRecordingBlob().then(() => {
        if (autoSubmitRef.current) {
          void submitRecording({ auto: true });
        }
      });
    };

    recorder.start(250);
    recordingStartedAtRef.current = Date.now();
    setSecondsLeft(MAX_RECORDING_SECONDS);
    setPhase("recording");

    const startedAt = Date.now();
    timerRef.current = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      const left = Math.max(0, MAX_RECORDING_SECONDS - elapsed);
      setSecondsLeft(left);
    }, 250);

    autoStopRef.current = window.setTimeout(() => {
      autoSubmitRef.current = true;
      stopRecording();
    }, MAX_RECORDING_SECONDS * 1000);
  }

  function stopRecording() {
    const recorder = mediaRecorderRef.current;
    if (!recorder) return;
    stopSpeechCapture();
    if (recorder.state !== "inactive") {
      recorder.stop();
    }
    if (timerRef.current != null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (autoStopRef.current != null) {
      window.clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
  }

  function reRecord() {
    setError(null);
    autoSubmitRef.current = false;
    resetBlobPreview();
    transcribeSeqRef.current += 1;
    setTranscript("");
    setInterimTranscript("");
    transcriptRef.current = "";
    interimTranscriptRef.current = "";
    transcriptEditedRef.current = false;
    setSpeechHint(null);
    setTranscribing(false);
    setTranscribeFailed(false);
    setSecondsLeft(MAX_RECORDING_SECONDS);
    setPhase("ready");
  }

  async function submitRecording(options?: { auto?: boolean }) {
    const blob = blobRef.current;
    const picked = format;
    const deviceKey = readDeviceKey();
    if (!blob || !picked || !deviceKey) {
      setError(t("submitFailed"));
      if (options?.auto) setPhase("review");
      return;
    }

    if (!meetingTypeRef.current) {
      setError(t("meetingRequired"));
      setPhase("review");
      return;
    }

    setPhase("submitting");
    setError(null);

    const body = new FormData();
    body.append(
      "audio",
      new File([blob], `voice.${picked.extension}`, {
        type: blob.type || picked.mimeType || "application/octet-stream",
      }),
    );
    body.append("mimeType", blob.type || picked.mimeType || "");
    body.append("extension", picked.extension);
    body.append("meetingType", meetingTypeRef.current);
    const spoken = clipTranscript(transcriptRef.current);
    if (spoken) body.append("transcript", spoken);

    try {
      const response = await fetch("/api/elders/help-requests", {
        method: "POST",
        headers: { "X-Elder-Device-Key": deviceKey },
        body,
      });
      const payload = (await response.json()) as {
        helpRequest?: { id: string };
        reused?: boolean;
        error?: string;
      };
      if (!response.ok || !payload.helpRequest?.id) {
        throw new Error(payload.error ?? "submit_failed");
      }

      setPhase("submitted");
      window.setTimeout(() => {
        router.replace(`/assist/status/${payload.helpRequest!.id}`);
      }, 1800);
    } catch {
      setError(t("submitFailed"));
      setPhase("review");
    }
  }

  const customPlace = elder.meetingPlace?.trim() || null;
  const resolvedCustomHint = customPlace
    ? t("meetingCustomHint", { place: customPlace })
    : t("meetingCustomFallbackHint", { address: elder.address });

  if (checkingOpen) {
    return (
      <Page backHref="/">
        <BigText tone="muted">{t("checkingOpen")}</BigText>
      </Page>
    );
  }

  if (openRequest) {
    return (
      <Page backHref="/">
        <BigText as="h1" size="title" tone="brand" className="text-center">
          {t("alreadyOpenTitle")}
        </BigText>
        <BigText className="text-center">{t("alreadyOpenBody")}</BigText>
        <BigButton href={`/assist/status/${openRequest.id}`} variant="assist">
          {t("openExisting")}
        </BigButton>
        <BigButton href="/" variant="neutral">
          {t("backHome")}
        </BigButton>
      </Page>
    );
  }

  return (
    <Page backHref="/" hideLanguageSwitcher={phase === "recording"}>
      <BigText as="h1" size="title" tone="brand" className="text-center">
        {t("title")}
      </BigText>

      {phase === "unsupported" ? (
        <BigText className="text-center text-emergency" size="caption">
          {t("unsupported")}
        </BigText>
      ) : null}

      {phase === "permissionDenied" ? (
        <section className="flex flex-col gap-4">
          <BigText className="text-emergency" size="caption">
            {t("micDeniedTitle")}
          </BigText>
          <BigText>{t("micDeniedIphone")}</BigText>
          <BigText>{t("micDeniedAndroid")}</BigText>
          <BigButton variant="assist" onClick={() => setPhase("ready")}>
            {t("tryAgain")}
          </BigButton>
        </section>
      ) : null}

      {phase === "ready" ? (
        <section className="flex flex-1 flex-col justify-center gap-5">
          <BigText className="text-center" tone="muted">
            {t("hint")}
          </BigText>
          <BigText className="text-center" tone="muted">
            {t("speechHint")}
          </BigText>

          <div className="rounded-2xl border-2 border-border bg-surface px-4 py-4">
            <BigText size="caption" tone="assist" className="mb-2">
              {t("examplesTitle")}
            </BigText>
            <ul className="flex flex-col gap-2">
              <li>
                <BigText>{t("example1")}</BigText>
              </li>
              <li>
                <BigText>{t("example2")}</BigText>
              </li>
              <li>
                <BigText>{t("example3")}</BigText>
              </li>
            </ul>
          </div>

          <div className="flex flex-col gap-3">
            <BigText size="caption" className="text-center">
              {t("meetingTitle")}
            </BigText>
            <BigButton
              variant={meetingType === "home" ? "assist" : "assistSoft"}
              className="whitespace-normal text-[22px] leading-snug"
              onClick={() => setMeetingType("home")}
            >
              {t("meetingHome")}
            </BigButton>
            <BigText className="text-center" tone="muted" size="caption">
              {t("meetingHomeHint", { address: elder.address })}
            </BigText>
            <BigButton
              variant={meetingType === "custom" ? "assist" : "assistSoft"}
              className="whitespace-normal text-[22px] leading-snug"
              onClick={() => setMeetingType("custom")}
            >
              {t("meetingCustom")}
            </BigButton>
            <BigText className="text-center" tone="muted" size="caption">
              {resolvedCustomHint}
            </BigText>
            {!customPlace ? (
              <Link
                href="/profile"
                className="text-center text-[20px] font-semibold text-assist underline"
              >
                {t("meetingEditLink")}
              </Link>
            ) : null}
          </div>

          <BigButton
            variant="assist"
            className="min-h-[160px] whitespace-normal text-[28px] leading-snug"
            onClick={() => void startRecording()}
          >
            {t("start")}
          </BigButton>
        </section>
      ) : null}

      {phase === "recording" ? (
        <section className="flex flex-1 flex-col items-center justify-center gap-6">
          <div
            className="elder-recording-pulse flex size-40 items-center justify-center rounded-full bg-assist text-[28px] font-bold text-assist-fg"
            aria-live="polite"
          >
            {secondsLeft}
          </div>
          <BigText className="text-center" size="caption" tone="assist">
            {t("recording")}
          </BigText>
          <BigText className="text-center" tone="muted">
            {t("countdown", { seconds: secondsLeft })}
          </BigText>
          <BigText className="text-center" tone="muted">
            {t("maxSeconds", { seconds: MAX_RECORDING_SECONDS })}
          </BigText>
          <div className="w-full rounded-2xl border-2 border-border bg-surface px-4 py-4">
            <BigText size="caption" tone="assist" className="mb-2 text-center">
              {t("speechLiveTitle")}
            </BigText>
            <BigText className="text-center">
              {transcript || interimTranscript
                ? `${transcript}${interimTranscript ? ` ${interimTranscript}` : ""}`
                : speechSupported
                  ? t("speechListening")
                  : t("speechUnsupported")}
            </BigText>
          </div>
          {speechHint ? (
            <BigText className="text-center" tone="muted">
              {speechHint}
            </BigText>
          ) : null}
          <BigButton
            variant="emergency"
            onClick={() => {
              autoSubmitRef.current = false;
              stopRecording();
            }}
          >
            {t("stop")}
          </BigButton>
        </section>
      ) : null}

      {phase === "review" || phase === "submitting" ? (
        <section className="flex flex-1 flex-col gap-4">
          {phase === "submitting" && autoSubmitRef.current ? (
            <BigText className="text-center" tone="assist">
              {t("autoSubmitting")}
            </BigText>
          ) : (
            <BigText className="text-center" tone="muted">
              {t("reviewHint")}
            </BigText>
          )}
          {audioUrl ? (
            <BigAudioReview src={audioUrl} disabled={phase === "submitting"} />
          ) : null}

          <BigField
            id="voice-transcript"
            label={t("speechReviewLabel")}
            multiline
            rows={4}
            maxLength={MAX_TRANSCRIPT_CHARS}
            value={transcript}
            disabled={phase === "submitting"}
            placeholder={t("speechReviewPlaceholder")}
            onChange={(event) => {
              const next = event.target.value.slice(0, MAX_TRANSCRIPT_CHARS);
              transcriptEditedRef.current = true;
              setTranscript(next);
              transcriptRef.current = next;
            }}
          />
          {transcribing ? (
            <BigText className="text-center" tone="assist">
              {t("speechConverting")}
            </BigText>
          ) : transcribeFailed ? (
            <BigText className="text-center" tone="muted">
              {t("speechConvertFailed")}
            </BigText>
          ) : (
            <BigText className="text-center" tone="muted">
              {t("speechReviewHint")}
            </BigText>
          )}

          <div className="flex flex-col gap-3">
            <BigText size="caption" className="text-center">
              {t("meetingTitle")}
            </BigText>
            <BigButton
              variant={meetingType === "home" ? "assist" : "assistSoft"}
              disabled={phase === "submitting"}
              className="whitespace-normal text-[22px] leading-snug"
              onClick={() => setMeetingType("home")}
            >
              {t("meetingHome")}
            </BigButton>
            <BigButton
              variant={meetingType === "custom" ? "assist" : "assistSoft"}
              disabled={phase === "submitting"}
              className="whitespace-normal text-[22px] leading-snug"
              onClick={() => setMeetingType("custom")}
            >
              {t("meetingCustom")}
            </BigButton>
          </div>

          <BigButton
            variant="neutral"
            disabled={phase === "submitting"}
            onClick={reRecord}
          >
            {t("reRecord")}
          </BigButton>
          <BigButton
            variant="assist"
            disabled={phase === "submitting" || transcribing}
            onClick={() => void submitRecording()}
          >
            {phase === "submitting"
              ? t("submitting")
              : transcribing
                ? t("speechConverting")
                : t("submit")}
          </BigButton>
        </section>
      ) : null}

      {phase === "submitted" ? (
        <section className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <BigText as="h2" size="title" tone="assist">
            {t("submitted")}
          </BigText>
          <BigText tone="muted">{t("redirecting")}</BigText>
        </section>
      ) : null}

      {error ? (
        <p role="alert" className="text-[22px] font-bold text-emergency">
          {error}
        </p>
      ) : null}
    </Page>
  );
}

export function VoiceAssistScreen() {
  return (
    <ElderSessionGate>
      {(elder) => <VoiceAssistContent elder={elder} />}
    </ElderSessionGate>
  );
}
