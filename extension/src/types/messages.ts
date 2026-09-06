// Background ↔ Popup メッセージ
export type StartCaptureMessage = {
  type: "START_CAPTURE";
};

export type StopCaptureMessage = {
  type: "STOP_CAPTURE";
};

export type GetStatusMessage = {
  type: "GET_STATUS";
};

export type StatusResponse = {
  isRecording: boolean;
  serverConnected: boolean;
};

// Background ↔ Offscreen メッセージ
export type StartRecordingMessage = {
  type: "START_RECORDING";
  target: "offscreen";
  streamId: string;
  source: "tab" | "desktop";
  serverUrl: string;
  chunkInterval: number;
  language: string;
};

export type StopRecordingMessage = {
  type: "STOP_RECORDING";
  target: "offscreen";
};

// Offscreen → Background → SidePanel メッセージ
export type TranscriptionResultMessage = {
  type: "TRANSCRIPTION_RESULT";
  segments: TranscriptionSegment[];
  text: string;
  chunkIndex: number;
};

export type RecordingStateMessage = {
  type: "RECORDING_STATE";
  isRecording: boolean;
};

export type ErrorMessage = {
  type: "ERROR";
  message: string;
};

export type TranscriptionSegment = {
  start: number;
  end: number;
  text: string;
};

// Popup → Background: サイドパネルを開く
export type OpenSidePanelMessage = {
  type: "OPEN_SIDE_PANEL";
};

// SidePanel → Background: URLを開いて自動キャプチャ開始
export type OpenUrlAndCaptureMessage = {
  type: "OPEN_URL_AND_CAPTURE";
  url: string;
};

// SidePanel → Background: URLを開いてタブIDを返す
export type OpenUrlMessage = {
  type: "OPEN_URL";
  url: string;
};

// SidePanel → Background: streamId を渡してキャプチャ開始
export type StartCaptureWithStreamMessage = {
  type: "START_CAPTURE_WITH_STREAM";
  streamId: string;
};

// SidePanel → Background: テキストをファイル保存
export type SaveTranscriptMessage = {
  type: "SAVE_TRANSCRIPT";
  text: string;
};

export type ExtensionMessage =
  | StartCaptureMessage
  | StopCaptureMessage
  | GetStatusMessage
  | StartRecordingMessage
  | StopRecordingMessage
  | TranscriptionResultMessage
  | RecordingStateMessage
  | ErrorMessage
  | OpenSidePanelMessage
  | OpenUrlAndCaptureMessage
  | OpenUrlMessage
  | StartCaptureWithStreamMessage
  | SaveTranscriptMessage;

// Storage に保存する設定
export type Settings = {
  serverUrl: string;
  chunkInterval: number; // seconds
  language: string;
};

export const DEFAULT_SETTINGS: Settings = {
  serverUrl: "http://localhost:3456",
  chunkInterval: 30,
  language: "ja",
};
