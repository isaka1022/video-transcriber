#!/usr/bin/env tsx
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

const execFileAsync = promisify(execFile);

function spawnAsync(
  cmd: string,
  args: string[],
  options: { timeout?: number } = {}
): Promise<{ code: number; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stderr });
    });
    child.on("error", reject);
    if (options.timeout) {
      setTimeout(() => {
        child.kill();
        reject(new Error(`Process timed out after ${options.timeout}ms`));
      }, options.timeout);
    }
  });
}

const DEFAULT_MODEL_PATH = path.join(
  process.env.HOME ?? "~",
  ".local/share/whisper-cpp/models/ggml-large-v3.bin"
);

function printUsage(): void {
  console.log(`Usage: tsx scripts/transcribe.ts [options] <audio-file-or-url>

音声ファイルまたは動画URLを whisper-cpp で文字起こしします。
URLの場合は yt-dlp で音声をダウンロードしてから処理します。

Options:
  -l, --language <lang>   言語コード (default: ja)
  -m, --model <path>      whisper-cpp モデルのパス
  -f, --format <format>   出力形式: text, json, srt (default: text)
  -o, --output <file>     出力ファイルパス (省略時は stdout)
  -h, --help              ヘルプを表示

Examples:
  tsx scripts/transcribe.ts recording.mp3
  tsx scripts/transcribe.ts https://www.youtube.com/watch?v=xxxx
  tsx scripts/transcribe.ts -l en -f srt meeting.wav
  tsx scripts/transcribe.ts -f json -o result.json podcast.m4a`);
}

async function downloadAudio(url: string, destPath: string): Promise<void> {
  console.error("音声をダウンロード中...");
  const result = await spawnAsync("yt-dlp", [
    "-x",
    "--audio-format", "wav",
    "--audio-quality", "0",
    "--postprocessor-args", "ffmpeg:-ar 16000 -ac 1 -sample_fmt s16",
    "-o", destPath,
    "--no-playlist",
    url,
  ], { timeout: 600_000 });

  if (result.code !== 0) {
    throw new Error(`yt-dlp failed (code ${result.code}): ${result.stderr}`);
  }
}

interface Segment {
  start: number;
  end: number;
  text: string;
}

function parseTimestamp(ts: string): number {
  const parts = ts.split(":");
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  const seconds = Number(parts[2].replace(",", "."));
  return hours * 3600 + minutes * 60 + seconds;
}

function formatSrtTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.round((seconds % 1) * 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

function formatOutput(
  segments: Segment[],
  format: string
): string {
  switch (format) {
    case "json":
      return JSON.stringify({ segments, text: segments.map((s) => s.text).join("") }, null, 2);

    case "srt":
      return segments
        .map(
          (seg, i) =>
            `${i + 1}\n${formatSrtTime(seg.start)} --> ${formatSrtTime(seg.end)}\n${seg.text}\n`
        )
        .join("\n");

    case "text":
    default:
      return segments.map((s) => s.text).join("");
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  let language = "ja";
  let modelPath = DEFAULT_MODEL_PATH;
  let format = "text";
  let outputPath: string | undefined;
  let inputPath: string | undefined;

  for (let i = 0; i < args.length; i++) {
    switch (args[i]) {
      case "-l":
      case "--language":
        language = args[++i];
        break;
      case "-m":
      case "--model":
        modelPath = args[++i];
        break;
      case "-f":
      case "--format":
        format = args[++i];
        break;
      case "-o":
      case "--output":
        outputPath = args[++i];
        break;
      case "-h":
      case "--help":
        printUsage();
        process.exit(0);
      default:
        if (args[i].startsWith("-")) {
          console.error(`Unknown option: ${args[i]}`);
          process.exit(1);
        }
        inputPath = args[i];
    }
  }

  if (!inputPath) {
    printUsage();
    process.exit(1);
  }

  const input = inputPath as string;
  const isUrl = input.startsWith("http://") || input.startsWith("https://");

  const tmpDir = path.join(os.tmpdir(), "video-transcriber-cli");
  await fs.mkdir(tmpDir, { recursive: true });

  const baseName = isUrl
    ? `url-${Date.now()}`
    : path.basename(path.resolve(input), path.extname(input));
  const wavPath = path.join(tmpDir, `${baseName}-${Date.now()}.wav`);

  try {
    if (isUrl) {
      // yt-dlp で音声をダウンロード（16kHz WAV 直接出力）
      await downloadAudio(input, wavPath);
    } else {
      // 入力ファイルの存在チェック
      const resolvedInput = path.resolve(input);
      try {
        await fs.access(resolvedInput);
      } catch {
        console.error(`Error: ファイルが見つかりません: ${resolvedInput}`);
        process.exit(1);
      }

      // ffmpeg で WAV に変換
      console.error("音声を変換中...");
      await execFileAsync("ffmpeg", [
        "-i", resolvedInput,
        "-ar", "16000",
        "-ac", "1",
        "-sample_fmt", "s16",
        "-y",
        wavPath,
      ]);
    }

    // whisper-cpp で文字起こし
    console.error("文字起こし中...");
    const jsonOutputPath = wavPath.replace(/\.wav$/, "");

    const whisperResult = await spawnAsync("whisper-cli", [
      "-m", modelPath,
      "-l", language,
      "-f", wavPath,
      "-oj",
      "-of", jsonOutputPath,
      "-np",
    ], { timeout: 1_800_000 });

    if (whisperResult.code !== 0) {
      throw new Error(`whisper-cli failed (code ${whisperResult.code}): ${whisperResult.stderr}`);
    }

    const jsonPath = `${jsonOutputPath}.json`;
    const raw = await fs.readFile(jsonPath, "utf-8");
    const parsed = JSON.parse(raw) as {
      transcription: Array<{
        timestamps: { from: string; to: string };
        text: string;
      }>;
    };

    const segments: Segment[] = parsed.transcription.map((seg) => ({
      start: parseTimestamp(seg.timestamps.from),
      end: parseTimestamp(seg.timestamps.to),
      text: seg.text.trim(),
    }));

    const output = formatOutput(segments, format);

    if (outputPath) {
      await fs.writeFile(outputPath, output, "utf-8");
      console.error(`出力: ${outputPath}`);
    } else {
      console.log(output);
    }

    // 一時ファイル削除
    await fs.unlink(jsonPath).catch(() => {});
    await fs.unlink(wavPath).catch(() => {});
  } catch (error) {
    const err = error as Error & { stderr?: string; stdout?: string };
    console.error(`Error: ${err.message}`);
    if (err.stderr) console.error(`stderr: ${err.stderr}`);
    if (err.stdout) console.error(`stdout: ${err.stdout}`);
    // クリーンアップ
    await fs.unlink(wavPath).catch(() => {});
    process.exit(1);
  }
}

main();
