import type { ExtensionMessage } from "../types/messages.js";

let mediaRecorder: MediaRecorder | null = null;
let mediaStream: MediaStream | null = null;
let chunkTimer: ReturnType<typeof setTimeout> | null = null;
let chunkIndex = 0;
let serverUrl = "http://localhost:3456";
let language = "ja";
let chunkInterval = 30;
let isRecording = false;

async function startRecording(streamId: string, mediaSource: "tab" | "desktop" = "tab"): Promise<void> {
  // stream ID から MediaStream を取得
  mediaStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      mandatory: {
        chromeMediaSource: mediaSource,
        chromeMediaSourceId: streamId,
      },
    } as MediaTrackConstraints,
  });

  // スピーカーに音声を流す
  const audioCtx = new AudioContext();
  const source = audioCtx.createMediaStreamSource(mediaStream);
  source.connect(audioCtx.destination);

  chunkIndex = 0;
  isRecording = true;
  startNewChunk();
}

function startNewChunk(): void {
  if (!mediaStream || !isRecording) return;

  const chunks: Blob[] = [];

  mediaRecorder = new MediaRecorder(mediaStream, {
    mimeType: "audio/webm;codecs=opus",
  });

  mediaRecorder.ondataavailable = (event) => {
    if (event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  mediaRecorder.onstop = async () => {
    if (chunks.length === 0) return;

    const blob = new Blob(chunks, { type: "audio/webm;codecs=opus" });
    const currentIndex = chunkIndex;
    chunkIndex++;

    // サーバーに送信
    await sendToServer(blob, currentIndex);

    // まだ録音中なら次のチャンクを開始
    if (isRecording) {
      startNewChunk();
    }
  };

  mediaRecorder.start();

  // chunkInterval 秒後に stop → 次のチャンクへ
  chunkTimer = setTimeout(() => {
    if (mediaRecorder?.state === "recording") {
      mediaRecorder.stop();
    }
  }, chunkInterval * 1000);
}

async function sendToServer(blob: Blob, index: number): Promise<void> {
  const formData = new FormData();
  formData.append("audio", blob, `chunk-${index}.webm`);
  formData.append("language", language);

  try {
    const response = await fetch(`${serverUrl}/transcribe`, {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error ?? `HTTP ${response.status}`);
    }

    const result = await response.json();

    // 結果を Background → Side Panel に転送
    chrome.runtime.sendMessage({
      type: "TRANSCRIPTION_RESULT",
      segments: result.segments,
      text: result.text,
      chunkIndex: index,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Transcription failed";
    chrome.runtime.sendMessage({
      type: "ERROR",
      message: `Chunk ${index}: ${message}`,
    });
  }
}

function stopRecording(): void {
  isRecording = false;

  if (chunkTimer) {
    clearTimeout(chunkTimer);
    chunkTimer = null;
  }

  if (mediaRecorder?.state === "recording") {
    mediaRecorder.stop();
  }

  if (mediaStream) {
    mediaStream.getTracks().forEach((track) => track.stop());
    mediaStream = null;
  }

  mediaRecorder = null;
}

// メッセージリスナー
chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, _sender, sendResponse) => {
    if ("target" in message && message.target !== "offscreen") return;

    switch (message.type) {
      case "START_RECORDING": {
        serverUrl = message.serverUrl;
        chunkInterval = message.chunkInterval;
        language = message.language;

        startRecording(message.streamId, message.source)
          .then(() => sendResponse({ success: true }))
          .catch((error) => {
            const msg =
              error instanceof Error ? error.message : "Unknown error";
            sendResponse({ error: msg });
          });
        return true;
      }

      case "STOP_RECORDING": {
        stopRecording();
        sendResponse({ success: true });
        break;
      }
    }
  }
);
