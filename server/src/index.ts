import express from "express";
import cors from "cors";
import multer from "multer";
import path from "node:path";
import fs from "node:fs/promises";
import os from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { transcribe } from "./whisper.js";

const execFileAsync = promisify(execFile);

const PORT = Number(process.env.PORT ?? 3456);
const TEMP_DIR = path.join(os.tmpdir(), "video-transcriber");

const app = express();

app.use(
  cors({
    origin: (_origin, callback) => {
      // Chrome 拡張と localhost を許可
      callback(null, true);
    },
  })
);

const upload = multer({
  dest: TEMP_DIR,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
});

// ヘルスチェック
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// 文字起こしエンドポイント
app.post("/transcribe", upload.single("audio"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "No audio file provided" });
    return;
  }

  const inputPath = req.file.path;
  const wavPath = `${inputPath}.wav`;

  try {
    // ffmpeg で WAV に変換 (16kHz, 16-bit, mono)
    await execFileAsync("ffmpeg", [
      "-i",
      inputPath,
      "-ar",
      "16000",
      "-ac",
      "1",
      "-sample_fmt",
      "s16",
      "-y",
      wavPath,
    ]);

    const language = (req.body?.language as string) ?? "ja";
    const modelPath = req.body?.modelPath as string | undefined;

    const result = await transcribe(wavPath, { language, modelPath });

    res.json(result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown error occurred";
    console.error("Transcription error:", message);
    res.status(500).json({ error: message });
  } finally {
    // 一時ファイルを削除
    await fs.unlink(inputPath).catch(() => {});
    await fs.unlink(wavPath).catch(() => {});
  }
});

async function main() {
  await fs.mkdir(TEMP_DIR, { recursive: true });

  app.listen(PORT, () => {
    console.log(`Video Transcriber server running on http://localhost:${PORT}`);
    console.log(`Health check: http://localhost:${PORT}/health`);
  });
}

main();
