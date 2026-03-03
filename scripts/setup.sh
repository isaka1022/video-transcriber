#!/bin/bash
set -euo pipefail

echo "=== Video Transcriber セットアップ ==="
echo ""

# Homebrew チェック
if ! command -v brew &> /dev/null; then
  echo "Error: Homebrew がインストールされていません"
  echo "https://brew.sh からインストールしてください"
  exit 1
fi

# ffmpeg インストール
if command -v ffmpeg &> /dev/null; then
  echo "[OK] ffmpeg: $(ffmpeg -version 2>&1 | head -1)"
else
  echo "ffmpeg をインストールしています..."
  brew install ffmpeg
fi

# whisper-cpp インストール
if command -v whisper-cli &> /dev/null; then
  echo "[OK] whisper-cpp がインストール済み"
else
  echo "whisper-cpp をインストールしています..."
  brew install whisper-cpp
fi

# yt-dlp インストール（URL文字起こし用）
if command -v yt-dlp &> /dev/null; then
  echo "[OK] yt-dlp: $(yt-dlp --version)"
else
  echo "yt-dlp をインストールしています..."
  brew install yt-dlp
fi

# モデルディレクトリ
MODEL_DIR="$HOME/.local/share/whisper-cpp/models"
mkdir -p "$MODEL_DIR"

# モデル選択
echo ""
echo "使用するモデルを選択してください:"
echo "  1) large-v3 (~3GB, 高精度, 推奨)"
echo "  2) small (~490MB, 軽量)"
echo "  3) スキップ (既にモデルがある場合)"
echo ""
read -p "選択 [1/2/3]: " choice

case "$choice" in
  1)
    MODEL_NAME="ggml-large-v3.bin"
    MODEL_URL="https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3.bin"
    ;;
  2)
    MODEL_NAME="ggml-small.bin"
    MODEL_URL="https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin"
    ;;
  3)
    echo "モデルダウンロードをスキップしました"
    MODEL_URL=""
    ;;
  *)
    echo "無効な選択です。スキップします。"
    MODEL_URL=""
    ;;
esac

if [ -n "${MODEL_URL:-}" ]; then
  MODEL_PATH="$MODEL_DIR/$MODEL_NAME"
  if [ -f "$MODEL_PATH" ]; then
    echo "[OK] モデルは既にダウンロード済み: $MODEL_PATH"
  else
    echo "モデルをダウンロードしています（時間がかかる場合があります）..."
    curl -L --progress-bar -o "$MODEL_PATH" "$MODEL_URL"
    echo "[OK] ダウンロード完了: $MODEL_PATH"
  fi
fi

# npm install
echo ""
echo "依存関係をインストールしています..."

cd "$(dirname "$0")/.."

echo "--- server ---"
cd server && npm install
cd ..

echo "--- extension ---"
cd extension && npm install
cd ..

echo ""
echo "=== セットアップ完了 ==="
echo ""
echo "使い方:"
echo "  1. cd server && npm run dev    # ローカルサーバー起動"
echo "  2. cd extension && npm run dev  # 拡張をビルド (extension/dist/)"
echo "  3. chrome://extensions で extension/dist/ を読み込み"
echo "  4. 動画を再生 → 拡張の Start ボタンで文字起こし開始"
echo "  5. URL文字起こし: npx tsx scripts/transcribe.ts <URL>"
