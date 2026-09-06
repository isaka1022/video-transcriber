import type { Settings, StatusResponse } from "../types/messages.js";
import { DEFAULT_SETTINGS } from "../types/messages.js";

const startBtn = document.getElementById("start-btn") as HTMLButtonElement;
const stopBtn = document.getElementById("stop-btn") as HTMLButtonElement;
const sidepanelBtn = document.getElementById(
  "sidepanel-btn"
) as HTMLButtonElement;
const serverDot = document.getElementById("server-dot")!;
const serverStatusText = document.getElementById("server-status-text")!;
const languageSelect = document.getElementById(
  "language"
) as HTMLSelectElement;
const chunkIntervalInput = document.getElementById(
  "chunk-interval"
) as HTMLInputElement;
const errorMsg = document.getElementById("error-msg")!;

function showError(message: string): void {
  errorMsg.textContent = message;
  errorMsg.style.display = "block";
  setTimeout(() => {
    errorMsg.style.display = "none";
  }, 5000);
}

function updateUI(status: StatusResponse): void {
  // サーバー状態
  if (status.serverConnected) {
    serverDot.className = "server-dot connected";
    serverStatusText.textContent = "サーバー接続済み";
  } else {
    serverDot.className = "server-dot disconnected";
    serverStatusText.textContent = "サーバー未接続";
  }

  // ボタン状態
  startBtn.disabled = status.isRecording || !status.serverConnected;
  stopBtn.disabled = !status.isRecording;
}

async function loadSettings(): Promise<void> {
  const result = await chrome.storage.local.get("settings");
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    ...(result.settings as Partial<Settings>),
  };
  languageSelect.value = settings.language;
  chunkIntervalInput.value = String(settings.chunkInterval);
}

async function saveSettings(): Promise<void> {
  const settings: Settings = {
    serverUrl: DEFAULT_SETTINGS.serverUrl,
    language: languageSelect.value,
    chunkInterval: Number(chunkIntervalInput.value) || 30,
  };
  await chrome.storage.local.set({ settings });
}

// ステータス取得
function refreshStatus(): void {
  chrome.runtime.sendMessage({ type: "GET_STATUS" }, (response) => {
    if (chrome.runtime.lastError) return;
    if (response) {
      updateUI(response as StatusResponse);
    }
  });
}

// 開始ボタン
startBtn.addEventListener("click", async () => {
  await saveSettings();
  startBtn.disabled = true;

  // ポップアップ内で tabCapture の streamId を取得（user gesture chain を維持）
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    showError("アクティブなタブが見つかりません");
    startBtn.disabled = false;
    return;
  }

  chrome.tabCapture.getMediaStreamId({ targetTabId: tab.id }, (streamId) => {
    if (chrome.runtime.lastError || !streamId) {
      showError(chrome.runtime.lastError?.message ?? "キャプチャに失敗しました");
      startBtn.disabled = false;
      return;
    }

    // streamId を background に渡してキャプチャ開始
    chrome.runtime.sendMessage(
      { type: "START_CAPTURE_WITH_STREAM", streamId },
      (response) => {
        if (response?.error) {
          showError(response.error);
        } else {
          chrome.runtime.sendMessage({ type: "OPEN_SIDE_PANEL" });
        }
        refreshStatus();
      }
    );
  });
});

// 停止ボタン
stopBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "STOP_CAPTURE" }, (response) => {
    if (response?.error) {
      showError(response.error);
    }
    refreshStatus();
  });
});

// サイドパネルボタン
sidepanelBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "OPEN_SIDE_PANEL" });
});

// 設定変更時に保存
languageSelect.addEventListener("change", saveSettings);
chunkIntervalInput.addEventListener("change", saveSettings);

// 録音状態の変化をリアルタイムで受け取る
chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "RECORDING_STATE") {
    refreshStatus();
  }
});

// 初期化
loadSettings();
refreshStatus();
