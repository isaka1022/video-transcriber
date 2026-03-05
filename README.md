# Video Transcriber

Web動画・音声の音声をキャプチャして、ローカルの [whisper-cpp](https://github.com/ggerganov/whisper.cpp) で文字起こしするツールです。クラウドAPIは使用せず、すべてローカルで処理します。

## 構成

- **Chrome 拡張** (`extension/`) … ブラウザタブの音声をキャプチャしてサーバーに送信
- **ローカルサーバー** (`server/`) … 音声を受け取り、whisper-cpp で文字起こし
- **CLI スクリプト** (`scripts/`) … 音声ファイルや YouTube URL を直接文字起こし

## 必要環境

- **Node.js** 18+
- **whisper-cpp**（`whisper-cli` コマンドが使えること）
- **ffmpeg**
- **yt-dlp**（CLI で URL を扱う場合のみ）

### whisper-cpp のセットアップ

1. [whisper.cpp](https://github.com/ggerganov/whisper.cpp) をビルド
2. `whisper-cli` をパスが通る場所に配置
3. モデルをダウンロードして `~/.local/share/whisper-cpp/models/ggml-large-v3.bin` に配置  
   （または `-m` オプションでパスを指定）

## セットアップ

### 1. サーバーを起動

```bash
cd server
npm install
npm run dev
```

デフォルトで `http://localhost:3456` で起動します。`PORT` 環境変数で変更可能です。

### 2. Chrome 拡張を読み込む

1. `extension` ディレクトリで `npm run build` を実行
2. Chrome の `chrome://extensions/` を開く
3. 「デベロッパーモード」を有効化
4. 「パッケージ化されていない拡張機能を読み込む」で `extension/dist` を選択

### 3. 使い方

1. サーバーを起動した状態で、文字起こししたい動画・音声のページを開く（YouTube、Spotify Web Player など）
2. 拡張アイコンをクリック → 「録音開始」
3. サイドパネルで文字起こし結果を確認
4. または、サイドパネルに URL を入力して「開始」→ 新しいタブで開き、自動でキャプチャ開始

## CLI での文字起こし

音声ファイルや YouTube URL を直接文字起こしできます。

```bash
# 音声ファイル
npx tsx scripts/transcribe.ts recording.mp3

# YouTube URL
npx tsx scripts/transcribe.ts https://www.youtube.com/watch?v=xxxx

# オプション例（英語、SRT形式で出力）
npx tsx scripts/transcribe.ts -l en -f srt -o output.srt meeting.wav

# ヘルプ
npx tsx scripts/transcribe.ts -h
```

| オプション | 説明 |
|-----------|------|
| `-l, --language` | 言語コード（デフォルト: `ja`） |
| `-m, --model` | whisper-cpp モデルのパス |
| `-f, --format` | 出力形式: `text`, `json`, `srt` |
| `-o, --output` | 出力ファイルパス |

## ライセンス

CC BY-NC 4.0（表示・非営利） - 詳細は [LICENSE](LICENSE) を参照してください。
