import { spawn } from "node:child_process";
import path from "node:path";
import fs from "node:fs/promises";

function spawnAsync(
  cmd: string,
  args: string[],
  options: { timeout?: number } = {}
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`whisper-cli failed (code ${code}): ${stderr}`));
      }
    });
    child.on("error", reject);
    if (options.timeout) {
      setTimeout(() => {
        child.kill();
        reject(new Error(`whisper-cli timed out after ${options.timeout}ms`));
      }, options.timeout);
    }
  });
}

const DEFAULT_MODEL_PATH = path.join(
  process.env.HOME ?? "~",
  ".local/share/whisper-cpp/models/ggml-large-v3.bin"
);

interface WhisperSegment {
  start: number;
  end: number;
  text: string;
}

interface WhisperResult {
  segments: WhisperSegment[];
  text: string;
}

export async function transcribe(
  wavPath: string,
  options: { language?: string; modelPath?: string } = {}
): Promise<WhisperResult> {
  const model = options.modelPath ?? DEFAULT_MODEL_PATH;
  const language = options.language ?? "ja";

  // whisper-cpp の JSON 出力を使用
  const jsonOutputPath = wavPath.replace(/\.wav$/, "");

  const args = [
    "-m",
    model,
    "-l",
    language,
    "-f",
    wavPath,
    "-oj",
    "-of",
    jsonOutputPath,
    "-np",
  ];

  await spawnAsync("whisper-cli", args, { timeout: 120_000 });

  // whisper-cpp は {outputPath}.json を出力
  const jsonPath = `${jsonOutputPath}.json`;
  const raw = await fs.readFile(jsonPath, "utf-8");
  const parsed = JSON.parse(raw) as {
    transcription: Array<{
      timestamps: { from: string; to: string };
      text: string;
    }>;
  };

  const segments: WhisperSegment[] = parsed.transcription.map((seg) => ({
    start: parseTimestamp(seg.timestamps.from),
    end: parseTimestamp(seg.timestamps.to),
    text: seg.text.trim(),
  }));

  const text = segments.map((s) => s.text).join("");

  // 一時ファイルを削除
  await fs.unlink(jsonPath).catch(() => {});

  return { segments, text };
}

function parseTimestamp(ts: string): number {
  // "HH:MM:SS.mmm" → seconds
  const parts = ts.split(":");
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  const seconds = Number(parts[2].replace(",", "."));
  return hours * 3600 + minutes * 60 + seconds;
}
