/**
 * Browser speech-to-text helper for the elder recording screen.
 * Uses the Web Speech API when available (Chrome / some Android browsers).
 */

type SpeechRecognitionResultLike = {
  isFinal: boolean;
  0: { transcript: string };
};

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
};

type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const candidate = window as Window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return candidate.SpeechRecognition ?? candidate.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() != null;
}

export const MAX_TRANSCRIPT_CHARS = 2000;

export function clipTranscript(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, MAX_TRANSCRIPT_CHARS);
}

export type SpeechCaptureHandle = {
  stop: () => void;
};

/**
 * Start live speech-to-text. Restarts automatically while the session
 * is active because some browsers stop after a short silence.
 */
export function startSpeechCapture(options: {
  lang: string;
  onText: (finalText: string, interimText: string) => void;
  onError?: (code: string) => void;
}): SpeechCaptureHandle | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) return null;
  const SpeechCtor = Ctor;

  let stopped = false;
  let finalText = "";
  let recognition: SpeechRecognitionLike | null = null;

  function attach() {
    if (stopped) return;
    recognition = new SpeechCtor();
    recognition.lang = options.lang;
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const piece = event.results[i]?.[0]?.transcript ?? "";
        if (event.results[i]?.isFinal) {
          finalText = clipTranscript(`${finalText} ${piece}`);
        } else {
          interim = `${interim} ${piece}`.trim();
        }
      }
      options.onText(finalText, interim);
    };

    recognition.onerror = (event) => {
      const code = event.error ?? "speech_error";
      // "no-speech" / "aborted" are common and should not block recording.
      if (code !== "no-speech" && code !== "aborted") {
        options.onError?.(code);
      }
    };

    recognition.onend = () => {
      if (!stopped) {
        try {
          attach();
        } catch {
          // Ignore restart races when the user already stopped.
        }
      }
    };

    try {
      recognition.start();
    } catch {
      options.onError?.("start_failed");
    }
  }

  attach();

  return {
    stop() {
      stopped = true;
      try {
        if (recognition) {
          recognition.onend = null;
          recognition.stop();
        }
      } catch {
        try {
          recognition?.abort();
        } catch {
          // Ignore.
        }
      }
      recognition = null;
    },
  };
}
