import type { ExtensionMessage } from "../types/messages.js";

const transcriptEl = document.getElementById("transcript")!;
const statusEl = document.getElementById("status")!;
const statusTextEl = document.getElementById("status-text")!;
const copyBtn = document.getElementById("copy-btn")!;
const clearBtn = document.getElementById("clear-btn")!;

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
  } else {
    statusEl.className = "status idle";
    statusTextEl.textContent = "停止中";
  }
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
      setRecordingState(message.isRecording);
      break;
    }

    case "ERROR": {
      addError(message.message);
      break;
    }
  }
});

// コピーボタン
copyBtn.addEventListener("click", async () => {
  if (!allText) return;
  await navigator.clipboard.writeText(allText);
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

// 初期状態を取得
chrome.runtime.sendMessage({ type: "GET_STATUS" }, (response) => {
  if (response?.isRecording != null) {
    setRecordingState(response.isRecording);
  }
});
