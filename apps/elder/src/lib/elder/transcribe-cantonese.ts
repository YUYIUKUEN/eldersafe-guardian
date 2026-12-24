/**
 * Cantonese speech-to-text for recorded help requests.
 * Decodes the uploaded clip with ffmpeg, then runs Whisper on the server
 * so phones that cannot run live browser recognition still get a transcript.
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { clipTranscript } from "@/lib/elder/speech-recognition";

const WHISPER_MODEL = "Xenova/whisper-small";
const WHISPER_SAMPLE_RATE = 16_000;
const MIN_AUDIO_SAMPLES = WHISPER_SAMPLE_RATE / 4;

type WhisperOutput = { text?: string } | Array<{ text?: string }>;

type WhisperPipeline = (
  audio: Float32Array,
  options: { language: string; task: string },
) => Promise<WhisperOutput>;

type GlobalWhisper = typeof globalThis & {
  __eldersafeCantoneseWhisper?: Promise<WhisperPipeline>;
};

function packageAnchors(): string[] {
  const cwd = process.cwd();
  return [
    path.join(cwd, "package.json"),
    path.join(cwd, "apps", "elder", "package.json"),
    path.join(cwd, "..", "package.json"),
    path.join(cwd, "..", "..", "package.json"),
  ];
}

function loadInstalledPackage(packageName: string): unknown {
  // Resolve with Node at runtime. A static import makes Turbopack fail the
  // elder dev server when the package is missing from the app node_modules.
  for (const anchor of packageAnchors()) {
    if (!existsSync(anchor)) continue;
    try {
      return createRequire(anchor)(packageName);
    } catch {
      // Try the next install location.
    }
  }
  return null;
}

function resolveFfmpegPath(): string {
  const fromEnv = process.env.FFMPEG_PATH?.trim();
  if (fromEnv && existsSync(fromEnv)) return fromEnv;
  const ffmpegStatic = loadInstalledPackage("ffmpeg-static");
  if (typeof ffmpegStatic === "string" && existsSync(ffmpegStatic)) {
    return ffmpegStatic;
  }
  return "ffmpeg";
}

function resolveTransformersModuleUrl(): string | null {
  // Turbopack only looks in the app's own node_modules. Node can also find a
  // copy hoisted to the monorepo root, so resolve from a few package anchors.
  for (const anchor of packageAnchors()) {
    if (!existsSync(anchor)) continue;
    try {
      const resolved = createRequire(anchor).resolve("@huggingface/transformers");
      return pathToFileURL(resolved).href;
    } catch {
      // Try the next install location.
    }
  }
  return null;
}

async function loadTransformers(): Promise<
  typeof import("@huggingface/transformers")
> {
  try {
    // Leave this import for Node at runtime. Turbopack otherwise fails the
    // elder dev server with "Can't resolve '@huggingface/transformers'".
    return await import(
      /* webpackIgnore: true */
      /* turbopackIgnore: true */
      "@huggingface/transformers"
    );
  } catch (error) {
    const moduleUrl = resolveTransformersModuleUrl();
    if (!moduleUrl) throw error;
    return (await import(
      /* webpackIgnore: true */
      /* turbopackIgnore: true */
      moduleUrl
    )) as typeof import("@huggingface/transformers");
  }
}

function getWhisperPipeline(): Promise<WhisperPipeline> {
  const globalState = globalThis as GlobalWhisper;
  if (!globalState.__eldersafeCantoneseWhisper) {
    globalState.__eldersafeCantoneseWhisper = (async () => {
      const { pipeline } = await loadTransformers();
      const transcriber = await pipeline(
        "automatic-speech-recognition",
        WHISPER_MODEL,
        { dtype: "q8" },
      );
      return transcriber as unknown as WhisperPipeline;
    })().catch((error: unknown) => {
      // Allow the next recording to retry if the model failed to load.
      globalState.__eldersafeCantoneseWhisper = undefined;
      throw error;
    });
  }
  return globalState.__eldersafeCantoneseWhisper;
}

function collectProcessOutput(
  command: string,
  args: string[],
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];

    child.stdout.on("data", (chunk: Buffer) => {
      stdout.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr.push(chunk);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error("AUDIO_DECODE_FAILED"));
        return;
      }
      resolve(Buffer.concat(stdout));
    });
  });
}

function pcmToFloat32(pcm: Buffer): Float32Array {
  const sampleCount = Math.floor(pcm.byteLength / 4);
  const samples = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i += 1) {
    samples[i] = pcm.readFloatLE(i * 4);
  }
  return samples;
}

async function decodeToWhisperAudio(
  bytes: Uint8Array,
  extension: string,
): Promise<Float32Array> {
  const dir = await mkdtemp(path.join(tmpdir(), "eldersafe-stt-"));
  const inputPath = path.join(dir, `clip.${extension || "webm"}`);
  try {
    await writeFile(inputPath, bytes);
    const pcm = await collectProcessOutput(resolveFfmpegPath(), [
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      inputPath,
      "-ac",
      "1",
      "-ar",
      String(WHISPER_SAMPLE_RATE),
      "-f",
      "f32le",
      "pipe:1",
    ]);
    return pcmToFloat32(pcm);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function readTranscriptText(output: WhisperOutput): string {
  if (Array.isArray(output)) {
    return output.map((item) => item.text ?? "").join(" ");
  }
  return output.text ?? "";
}

function cleanWhisperText(raw: string): string | null {
  const cleaned = clipTranscript(
    raw
      .replace(/\[(?:BLANK_AUDIO|MUSIC|NOISE|INAUDIBLE)\]/gi, " ")
      .replace(/\((?:inaudible|music|noise)\)/gi, " "),
  );
  return cleaned || null;
}

export async function transcribeCantoneseAudio(input: {
  bytes: Uint8Array;
  extension: string;
}): Promise<string | null> {
  if (input.bytes.byteLength < 800) return null;

  try {
    const audio = await decodeToWhisperAudio(input.bytes, input.extension);
    if (audio.length < MIN_AUDIO_SAMPLES) return null;

    const transcriber = await getWhisperPipeline();
    const output = await transcriber(audio, {
      language: "chinese",
      task: "transcribe",
    });
    return cleanWhisperText(readTranscriptText(output));
  } catch {
    // A missing speech package must not take down the elder site.
    return null;
  }
}
