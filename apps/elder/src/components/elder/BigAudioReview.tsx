"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { BigButton } from "@/components/ui/BigButton";
import { BigText } from "@/components/ui/BigText";

type BigAudioReviewProps = {
  src: string;
  disabled?: boolean;
};

/** Large play/pause review controls. Native audio widgets are too small for elders. */
export function BigAudioReview({ src, disabled = false }: BigAudioReviewProps) {
  const t = useTranslations("VoiceAssist");
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onEnded = () => setPlaying(false);
    const onPause = () => setPlaying(false);
    const onPlay = () => setPlaying(true);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("play", onPlay);
    return () => {
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("play", onPlay);
    };
  }, [src]);

  async function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    setFailed(false);
    try {
      if (audio.paused) {
        await audio.play();
      } else {
        audio.pause();
      }
    } catch {
      setFailed(true);
      setPlaying(false);
    }
  }

  return (
    <section className="flex flex-col gap-3">
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />
      <BigButton
        variant="assistSoft"
        disabled={disabled}
        onClick={() => void toggle()}
      >
        {playing ? t("pauseReplay") : t("replay")}
      </BigButton>
      {failed ? (
        <BigText tone="emergency" className="text-center">
          {t("replayFailed")}
        </BigText>
      ) : null}
    </section>
  );
}
