import type {
  ExtensionMessage,
  Settings,
  StatusResponse,
} from "../types/messages.js";
import { DEFAULT_SETTINGS } from "../types/messages.js";

// URL を開いてタブのロード完了後にキャプチャを開始
async function openUrlAndCapture(url: string): Promise<void> {
  const tab = await chrome.tabs.create({ url, active: true });
  if (!tab.id) throw new Error("タブの作成に失敗しました");

  const tabId = tab.id;

  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      reject(new Error("タブのロードがタイムアウトしました"));
    }, 30_000);

    function listener(
      updatedTabId: number,
      info: chrome.tabs.TabChangeInfo
    ): void {
      if (updatedTabId === tabId && info.status === "complete") {
        clearTimeout(timeout);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    }

    chrome.tabs.onUpdated.addListener(listener);
  });

  // 開いたタブを確実にアクティブにしてからキャプチャ
  await chrome.tabs.update(tabId, { active: true });
  // タブの切り替えが反映されるまで少し待つ
  await new Promise((r) => setTimeout(r, 500));

  await startCapture(tabId);
}

let isRecording = false;

async function getSettings(): Promise<Settings> {
  const result = await chrome.storage.local.get("settings");
  return { ...DEFAULT_SETTINGS, ...(result.settings as Partial<Settings>) };
}

async function ensureOffscreenDocument(): Promise<void> {
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });

  if (existingContexts.length > 0) return;

  await chrome.offscreen.createDocument({
    url: "src/offscreen/offscreen.html",
    reasons: [chrome.offscreen.Reason.USER_MEDIA],
    justification: "Recording tab audio for transcription",
  });
}

async function startCapture(tabId: number): Promise<void> {
  const settings = await getSettings();

  // サーバーのヘルスチェック
  try {
    const res = await fetch(`${settings.serverUrl}/health`);
    if (!res.ok) throw new Error("Server unhealthy");
  } catch {
    throw new Error(
      "サーバーに接続できません。server を起動してください。"
    );
  }

  // tabCapture の stream ID を取得
  const streamId = await new Promise<string>((resolve, reject) => {
    chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (id) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(id);
      }
    });
  });

  // Offscreen Document を作成
  await ensureOffscreenDocument();

  // Offscreen に録音開始を指示
  await chrome.runtime.sendMessage({
    type: "START_RECORDING",
    target: "offscreen",
    streamId,
    source: "tab" as const,
    serverUrl: settings.serverUrl,
    chunkInterval: settings.chunkInterval,
    language: settings.language,
  });

  isRecording = true;
  broadcastState();
}

async function stopCapture(): Promise<void> {
  await chrome.runtime.sendMessage({
    type: "STOP_RECORDING",
    target: "offscreen",
  }).catch(() => {});

  // Offscreen ドキュメントを閉じてストリームを完全に解放
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
  });
  if (contexts.length > 0) {
    await chrome.offscreen.closeDocument();
  }

  isRecording = false;
  broadcastState();
}

function broadcastState(): void {
  chrome.runtime.sendMessage({
    type: "RECORDING_STATE",
    isRecording,
  }).catch(() => {
    // Side panel や popup が閉じている場合は無視
  });
}

// メッセージハンドラ
chrome.runtime.onMessage.addListener(
  (
    message: ExtensionMessage,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void
  ) => {
    switch (message.type) {
      case "START_CAPTURE": {
        chrome.tabs.query(
          { active: true, currentWindow: true },
          async (tabs) => {
            const tab = tabs[0];
            if (!tab?.id || !tab.url) {
              sendResponse({ error: "アクティブなタブが見つかりません" });
              return;
            }
            if (tab.url.startsWith("chrome://") || tab.url.startsWith("chrome-extension://")) {
              sendResponse({ error: "Chromeの内部ページはキャプチャできません。対象のタブを開いてから再試行してください。" });
              return;
            }
            try {
              await startCapture(tab.id);
              sendResponse({ success: true });
            } catch (error) {
              const msg =
                error instanceof Error ? error.message : "Unknown error";
              sendResponse({ error: msg });
            }
          }
        );
        return true; // 非同期レスポンス
      }

      case "START_CAPTURE_WITH_STREAM": {
        // ポップアップから streamId を受け取ってキャプチャ開始
        (async () => {
          try {
            const settings = await getSettings();

            // サーバーのヘルスチェック
            try {
              const res = await fetch(`${settings.serverUrl}/health`);
              if (!res.ok) throw new Error("Server unhealthy");
            } catch {
              throw new Error("サーバーに接続できません。server を起動してください。");
            }

            await ensureOffscreenDocument();

            await chrome.runtime.sendMessage({
              type: "START_RECORDING",
              target: "offscreen",
              streamId: message.streamId,
              source: "desktop" as const,
              serverUrl: settings.serverUrl,
              chunkInterval: settings.chunkInterval,
              language: settings.language,
            });

            isRecording = true;
            broadcastState();
            sendResponse({ success: true });
          } catch (error) {
            const msg = error instanceof Error ? error.message : "Unknown error";
            sendResponse({ error: msg });
          }
        })();
        return true;
      }

      case "STOP_CAPTURE": {
        stopCapture()
          .then(() => sendResponse({ success: true }))
          .catch((error) => {
            const msg =
              error instanceof Error ? error.message : "Unknown error";
            sendResponse({ error: msg });
          });
        return true;
      }

      case "GET_STATUS": {
        (async () => {
          const settings = await getSettings();
          let serverConnected = false;
          try {
            const res = await fetch(`${settings.serverUrl}/health`);
            serverConnected = res.ok;
          } catch {
            // サーバー未起動
          }
          const response: StatusResponse = { isRecording, serverConnected };
          sendResponse(response);
        })();
        return true;
      }

      case "OPEN_URL_AND_CAPTURE": {
        openUrlAndCapture(message.url)
          .then(() => sendResponse({ success: true }))
          .catch((error) => {
            const msg =
              error instanceof Error ? error.message : "Unknown error";
            sendResponse({ error: msg });
          });
        return true;
      }

      case "SAVE_TRANSCRIPT": {
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, "0");
        const timestamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}`;
        const filename = `transcript-${timestamp}.txt`;
        const dataUrl = `data:text/plain;charset=utf-8,${encodeURIComponent(message.text)}`;
        chrome.downloads.download({ url: dataUrl, filename, saveAs: false });
        sendResponse({ success: true });
        break;
      }

      case "OPEN_SIDE_PANEL": {
        chrome.tabs.query(
          { active: true, currentWindow: true },
          async (tabs) => {
            const tab = tabs[0];
            if (tab?.windowId != null) {
              await chrome.sidePanel.open({ windowId: tab.windowId });
            }
            sendResponse({ success: true });
          }
        );
        return true;
      }

      case "TRANSCRIPTION_RESULT":
      case "ERROR":
        // Offscreen からの結果をそのまま転送（Side Panel が受信）
        // sendMessage は全リスナーに届く
        break;

      default:
        break;
    }
  }
);

// サイドパネルの設定
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
