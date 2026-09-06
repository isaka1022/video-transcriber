import type { ExtensionMessage } from "../types/messages.js";

const transcriptEl = document.getElementById("transcript")!;
const statusEl = document.getElementById("status")!;
const statusTextEl = document.getElementById("status-text")!;
const copyBtn = document.getElementById("copy-btn")!;
const clearBtn = document.getElementById("clear-btn")!;
const captureBtn = document.getElementById("capture-btn") as HTMLButtonElement;
const stopBtn = document.getElementById("stop-btn") as HTMLButtonElement;
const urlInput = document.getElementById("url-input") as HTMLInputElement;
const urlSubmitBtn = document.getElementById("url-submit")!;

let allText = "";

function formatTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

function removePlaceholder(): void {
  const placeholder = transcriptEl.querySelector(".placeholder");
  if (placeholder) placeholder.remove();
}

function addChunkDivider(chunkIndex: number): void {
  if (chunkIndex === 0) return;
  const divider = document.createElement("div");
  divider.className = "chunk-divider";
  divider.textContent = `--- チャンク ${chunkIndex + 1} ---`;
  transcriptEl.appendChild(divider);
}

function addSegment(
  text: string,
  start: number,
  _end: number
): void {
  const segEl = document.createElement("div");
  segEl.className = "segment";

  const timestampEl = document.createElement("span");
  timestampEl.className = "timestamp";
  timestampEl.textContent = `[${formatTime(start)}]`;

  const textEl = document.createElement("span");
  textEl.className = "text";
  textEl.textContent = text;

  segEl.appendChild(timestampEl);
  segEl.appendChild(textEl);
  transcriptEl.appendChild(segEl);
}

function addError(message: string): void {
  removePlaceholder();
  const errorEl = document.createElement("div");
  errorEl.className = "error";
  errorEl.textContent = message;
  transcriptEl.appendChild(errorEl);
  scrollToBottom();
}

function scrollToBottom(): void {
  transcriptEl.scrollTop = transcriptEl.scrollHeight;
}

function setRecordingState(recording: boolean): void {
  if (recording) {
    statusEl.className = "status recording";
    statusTextEl.textContent = "録音中";
    captureBtn.disabled = true;
    stopBtn.disabled = false;
  } else {
    statusEl.className = "status idle";
    statusTextEl.textContent = "停止中";
    captureBtn.disabled = false;
    stopBtn.disabled = true;
  }
}

function saveTranscript(): void {
  chrome.runtime.sendMessage({ type: "SAVE_TRANSCRIPT", text: allText });
}

// メッセージリスナー
chrome.runtime.onMessage.addListener((message: ExtensionMessage) => {
  switch (message.type) {
    case "TRANSCRIPTION_RESULT": {
      removePlaceholder();
      addChunkDivider(message.chunkIndex);

      for (const seg of message.segments) {
        addSegment(seg.text, seg.start, seg.end);
        allText += seg.text;
      }
      scrollToBottom();
      break;
    }

    case "RECORDING_STATE": {
      const wasRecording = statusEl.classList.contains("recording");
      setRecordingState(message.isRecording);
      if (wasRecording && !message.isRecording && allText) {
        saveTranscript();
      }
      break;
    }

    case "ERROR": {
      addError(message.message);
      break;
    }
  }
});

// キャプチャ開始ボタン（desktopCapture 経由）
captureBtn.addEventListener("click", () => {
  captureBtn.disabled = true;

  // タブ音声をキャプチャするためのメディア選択ダイアログを表示
  chrome.desktopCapture.chooseDesktopMedia(
    ["tab", "audio"],
    (streamId, _options) => {
      if (!streamId) {
        // ユーザーがキャンセル
        captureBtn.disabled = false;
        return;
      }

      // streamId を background に渡してキャプチャ開始
      chrome.runtime.sendMessage(
        { type: "START_CAPTURE_WITH_STREAM", streamId },
        (response) => {
          if (response?.error) {
            addError(response.error as string);
            captureBtn.disabled = false;
          }
        }
      );
    }
  );
});

// 停止ボタン
stopBtn.addEventListener("click", () => {
  stopBtn.disabled = true;
  chrome.runtime.sendMessage({ type: "STOP_CAPTURE" }, (response) => {
    if (response?.error) {
      addError(response.error as string);
      stopBtn.disabled = false;
    }
  });
});

// コピーボタン
copyBtn.addEventListener("click", async () => {
  if (!allText) return;
  try {
    await navigator.clipboard.writeText(allText);
  } catch {
    // サイドパネルでは clipboard API が使えない場合がある
    const textarea = document.createElement("textarea");
    textarea.value = allText;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    document.body.removeChild(textarea);
  }
  const original = copyBtn.textContent;
  copyBtn.textContent = "コピー済み";
  setTimeout(() => {
    copyBtn.textContent = original;
  }, 1500);
});

// クリアボタン
clearBtn.addEventListener("click", () => {
  allText = "";
  transcriptEl.innerHTML =
    '<p class="placeholder">文字起こし結果がここに表示されます</p>';
});

// URL入力欄のペースト対応（サイドパネルではキーボードショートカットが効かない場合がある）
urlInput.addEventListener("keydown", async (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "v") {
    e.preventDefault();
    try {
      const text = await navigator.clipboard.readText();
      const start = urlInput.selectionStart ?? urlInput.value.length;
      const end = urlInput.selectionEnd ?? urlInput.value.length;
      urlInput.value =
        urlInput.value.slice(0, start) + text + urlInput.value.slice(end);
      urlInput.selectionStart = urlInput.selectionEnd = start + text.length;
    } catch {
      // clipboardRead 権限がない場合はブラウザデフォルトに任せる
    }
  }
});

// URLフォーム
urlSubmitBtn.addEventListener("click", () => {
  const url = urlInput.value.trim();
  if (!url) return;

  urlSubmitBtn.textContent = "開始中...";
  urlSubmitBtn.setAttribute("disabled", "true");

  chrome.runtime.sendMessage(
    { type: "OPEN_URL_AND_CAPTURE", url },
    (response) => {
      urlSubmitBtn.removeAttribute("disabled");
      urlSubmitBtn.textContent = "▶ 開始";
      if (response?.error) {
        addError(response.error as string);
      } else {
        urlInput.value = "";
      }
    }
  );
});

// 初期状態を取得
chrome.runtime.sendMessage({ type: "GET_STATUS" }, (response) => {
  if (response?.isRecording != null) {
    setRecordingState(response.isRecording);
  }
});
