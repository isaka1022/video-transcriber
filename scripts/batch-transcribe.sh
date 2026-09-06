#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
REPORTS_DIR="$PROJECT_DIR/reports"
LOG_FILE="$REPORTS_DIR/batch-transcribe.log"

mkdir -p "$REPORTS_DIR"

declare -a VIDEO_IDS=(
  "N-h44BNrfeg"
  "uPP-Re-Twhc"
  "n0ZZeWg8thU"
  "-3CTBHA7ifk"
  "j7w-WZGqAmY"
  "eCBPH3tgCFM"
  "G-TagMVLQ2o"
  "rdGkRl0Sx38"
  "hzWH0AGExI8"
  "lw3fM-oeFcg"
  "qtRd47AviaA"
  "Esap6G0PXvo"
)

declare -a SLUGS=(
  "ai-lab-coat"
  "ai-will-see-you-now"
  "rewriting-rd-stack"
  "ai-womens-health"
  "ai-layer-longevity"
  "ai-inside-health-plan"
  "ai-population-scale"
  "from-model-to-motion"
  "capital-at-breakpoint"
  "new-lab-bench"
  "health-ai-commodity"
  "chelsea-clinton"
)

TOTAL=${#VIDEO_IDS[@]}

echo "=== Batch Transcription Start: $(date) ===" | tee "$LOG_FILE"
echo "Total videos: $TOTAL" | tee -a "$LOG_FILE"

for i in "${!VIDEO_IDS[@]}"; do
  NUM=$(printf "%02d" $((i + 1)))
  ID="${VIDEO_IDS[$i]}"
  SLUG="${SLUGS[$i]}"
  OUTPUT="$REPORTS_DIR/${NUM}-${SLUG}-transcript.txt"
  URL="https://www.youtube.com/watch?v=${ID}"

  if [[ -f "$OUTPUT" && -s "$OUTPUT" ]]; then
    echo "[$NUM/$TOTAL] SKIP (exists): $OUTPUT" | tee -a "$LOG_FILE"
    continue
  fi

  echo "[$NUM/$TOTAL] START: $SLUG ($URL) - $(date)" | tee -a "$LOG_FILE"

  if npx tsx "$SCRIPT_DIR/transcribe.ts" -l ja -f text -o "$OUTPUT" "$URL" 2>>"$LOG_FILE"; then
    CHARS=$(wc -m < "$OUTPUT" | tr -d ' ')
    echo "[$NUM/$TOTAL] DONE: $SLUG ($CHARS chars) - $(date)" | tee -a "$LOG_FILE"
  else
    echo "[$NUM/$TOTAL] FAIL: $SLUG - $(date)" | tee -a "$LOG_FILE"
  fi
done

echo "=== Batch Transcription End: $(date) ===" | tee -a "$LOG_FILE"
echo "Completed files:" | tee -a "$LOG_FILE"
ls -la "$REPORTS_DIR"/*-transcript.txt 2>/dev/null | tee -a "$LOG_FILE"
