import {
  PERMANENT_SUBTITLE_STANDARD,
  type EpisodeCueItem,
  type SubtitleStyleConfig,
} from '../types/productionLayout';

export const SUBTITLE_CANVAS_WIDTH = 1080;
export const SUBTITLE_CANVAS_HEIGHT = 1920;
export const SUBTITLE_BASE_FONT_PX = 84;
export const SUBTITLE_SAFE_MAX_LINE_WIDTH_PX = 920;
export const SUBTITLE_SHORT_PAIR_MAX_WIDTH_RATIO = 0.58;

let measureCanvasCtx: CanvasRenderingContext2D | null = null;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!measureCanvasCtx) {
    const canvas = document.createElement('canvas');
    measureCanvasCtx = canvas.getContext('2d');
  }
  return measureCanvasCtx;
}

function estimateFallbackTextWidthPx(
  text: string,
  fontSizePx: number,
  letterSpacingPx: number
): number {
  let widthUnits = 0;
  for (const ch of text) {
    if (ch === ' ') {
      widthUnits += 0.34;
    } else if ('IL1!|.,:;'.includes(ch)) {
      widthUnits += 0.36;
    } else if ('MW@#%&'.includes(ch)) {
      widthUnits += 0.94;
    } else if (ch >= 'A' && ch <= 'Z') {
      widthUnits += 0.69;
    } else {
      widthUnits += 0.58;
    }
  }
  const spacing = Math.max(0, text.length - 1) * letterSpacingPx;
  return widthUnits * fontSizePx + spacing;
}

export function measureSubtitleTextWidthPx(
  text: string,
  fontSizePx: number,
  style: SubtitleStyleConfig
): number {
  const ctx = getMeasureContext();
  if (ctx) {
    const fontStyle = style.fontStyle === 'italic' ? 'italic' : 'normal';
    const fontWeight = style.fontWeight || 800;
    const fontFamily = style.fontFamily || 'Poppins';
    ctx.font = `${fontStyle} ${fontWeight} ${fontSizePx}px "${fontFamily}", sans-serif`;
    const metrics = ctx.measureText(text);
    const spacing = Math.max(0, text.length - 1) * (style.letterSpacingPx || 0);
    return metrics.width + spacing;
  }
  return estimateFallbackTextWidthPx(text, fontSizePx, style.letterSpacingPx || 0);
}

export function computeBaseSubtitleFontPx(style: SubtitleStyleConfig): number {
  const pct = Number.isFinite(style.sizePercent) ? style.sizePercent : 70;
  return Math.max(22, Number(((SUBTITLE_BASE_FONT_PX * pct) / 100).toFixed(2)));
}

export function computeFittedSingleLineFontPx(
  displayText: string,
  style: SubtitleStyleConfig
): number {
  const basePx = computeBaseSubtitleFontPx(style);
  if (!displayText) return basePx;
  const measured = measureSubtitleTextWidthPx(displayText, basePx, style);
  if (measured <= SUBTITLE_SAFE_MAX_LINE_WIDTH_PX || measured <= 0) {
    return basePx;
  }
  // Controlled proportional shrink for exceptionally long words; never wrap or truncate
  const ratio = SUBTITLE_SAFE_MAX_LINE_WIDTH_PX / measured;
  return Math.max(24, Number((basePx * ratio).toFixed(2)));
}

function normalizeDisplayWord(rawWord: string, uppercase: boolean): string {
  // Trim leading/trailing comma or sentence-ending period for cleaner word-by-word cards,
  // while keeping ? and ! for expressive pacing; source script/VO text is never mutated.
  const cleaned = rawWord.replace(/^[,\s]+|[,\s.]+$/g, '');
  const token = cleaned || rawWord.trim();
  return uppercase ? token.toUpperCase() : token;
}

const SHORT_LEAD_WORDS = new Set([
  'DI',
  'KE',
  'SI',
  'OH',
  'EH',
  'YA',
  'NO',
  'IN',
  'ON',
  'AT',
  'TO',
  'OF',
  'BY',
  'A',
]);

/**
 * Deterministically partitions a cue text into 1-line subtitle chunks matching Kiboverse FINAL rules:
 * - Default mode ('word-by-word'): 1 word, or at most 2 short words when both fit cleanly on 1 line
 *   (e.g. "DI DUNIA" -> "INI" -> "ADA" -> "ATURAN" -> "ANEH").
 * - Never wraps to 2 lines in default mode; never drops or truncates words.
 */
export function buildWordByWordSubtitleChunks(
  rawText: string,
  style: SubtitleStyleConfig = PERMANENT_SUBTITLE_STANDARD
): string[] {
  const trimmed = rawText.replace(/\s+/g, ' ').trim();
  if (!trimmed) return [];

  if (style.mode === 'line-by-line') {
    const words = trimmed
      .split(' ')
      .map((w) => w.trim())
      .filter(Boolean);
    const lines: string[] = [];
    let current = '';
    for (const w of words) {
      const cand = current ? `${current} ${w}` : w;
      const dispCand = style.uppercase ? cand.toUpperCase() : cand;
      const basePx = computeBaseSubtitleFontPx(style);
      if (!current || measureSubtitleTextWidthPx(dispCand, basePx, style) <= SUBTITLE_SAFE_MAX_LINE_WIDTH_PX) {
        current = cand;
      } else {
        lines.push(style.uppercase ? current.toUpperCase() : current);
        current = w;
      }
    }
    if (current) {
      lines.push(style.uppercase ? current.toUpperCase() : current);
    }
    return lines;
  }

  const rawWords = trimmed
    .split(' ')
    .map((w) => normalizeDisplayWord(w, style.uppercase))
    .filter(Boolean);

  if (rawWords.length === 0) return [];

  const maxWords = Math.max(1, Math.min(2, style.maxShortWordsPerChunk || 2));
  const basePx = computeBaseSubtitleFontPx(style);
  const maxPairWidthPx = SUBTITLE_SAFE_MAX_LINE_WIDTH_PX * SUBTITLE_SHORT_PAIR_MAX_WIDTH_RATIO;

  const chunks: string[] = [];
  let i = 0;
  while (i < rawWords.length) {
    const first = rawWords[i];
    const next = i + 1 < rawWords.length ? rawWords[i + 1] : null;
    const upperFirst = first.toUpperCase();

    const firstIsVeryShortLead =
      first.length <= 2 || SHORT_LEAD_WORDS.has(upperFirst);

    if (maxWords >= 2 && next && firstIsVeryShortLead && next.length <= 8) {
      const combined = `${first} ${next}`;
      const width = measureSubtitleTextWidthPx(combined, basePx, style);
      if (width <= maxPairWidthPx) {
        chunks.push(combined);
        i += 2;
        continue;
      }
    }

    chunks.push(first);
    i += 1;
  }

  return chunks;
}

export interface ActiveSubtitleResolution {
  cue: EpisodeCueItem | null;
  displayText: string;
  chunkIndex: number;
  totalChunks: number;
  fittedFontPx: number;
  timingPrecision: 'word_timestamp' | 'estimated_local' | 'planned';
}

export function resolveActiveSubtitleCueAndChunk(
  cues: EpisodeCueItem[],
  playheadSec: number,
  style: SubtitleStyleConfig
): ActiveSubtitleResolution {
  const adjustedTime = playheadSec - (Number.isFinite(style.timingOffsetSec) ? style.timingOffsetSec : 0);

  const visibleCues = cues.filter((cue) => {
    if (cue.kind === 'narration' && !style.showNarration) return false;
    if (cue.kind === 'dialogue' && !style.showDialogue) return false;
    return cue.text.trim().length > 0;
  });

  const activeCue =
    visibleCues.find(
      (cue) => adjustedTime >= cue.startSec && adjustedTime <= cue.endSec
    ) ?? null;

  if (!activeCue) {
    return {
      cue: null,
      displayText: '',
      chunkIndex: -1,
      totalChunks: 0,
      fittedFontPx: computeBaseSubtitleFontPx(style),
      timingPrecision: 'planned',
    };
  }

  // Prefer imported per-word timestamps when available (respects pauses/silences strictly)
  const wordTs = activeCue.wordTimestamps;
  if (Array.isArray(wordTs) && wordTs.length > 0 && style.mode === 'word-by-word') {
    const activeIdx = wordTs.findIndex(
      (wt) => adjustedTime >= wt.startSec && adjustedTime <= wt.endSec
    );
    if (activeIdx < 0) {
      // Silence/pause between words: hide subtitle cleanly without stretching previous word
      return {
        cue: activeCue,
        displayText: '',
        chunkIndex: -1,
        totalChunks: wordTs.length,
        fittedFontPx: computeBaseSubtitleFontPx(style),
        timingPrecision: 'word_timestamp',
      };
    }

    const rawToken = normalizeDisplayWord(wordTs[activeIdx].word, style.uppercase);
    const fittedFontPx = computeFittedSingleLineFontPx(rawToken, style);
    return {
      cue: activeCue,
      displayText: rawToken,
      chunkIndex: activeIdx,
      totalChunks: wordTs.length,
      fittedFontPx,
      timingPrecision: 'word_timestamp',
    };
  }

  const customChunks =
    Array.isArray(activeCue.subtitleChunks) && activeCue.subtitleChunks.length > 0
      ? activeCue.subtitleChunks.map((c) => (style.uppercase ? c.toUpperCase() : c))
      : buildWordByWordSubtitleChunks(activeCue.text, style);

  if (customChunks.length === 0) {
    return {
      cue: activeCue,
      displayText: '',
      chunkIndex: -1,
      totalChunks: 0,
      fittedFontPx: computeBaseSubtitleFontPx(style),
      timingPrecision: activeCue.timingSource === 'estimated_local' ? 'estimated_local' : 'planned',
    };
  }

  const span = Math.max(0.05, activeCue.endSec - activeCue.startSec);
  const progress = Math.max(0, Math.min(0.999999, (adjustedTime - activeCue.startSec) / span));
  const chunkIndex = Math.min(
    customChunks.length - 1,
    Math.floor(progress * customChunks.length)
  );
  const displayText = customChunks[chunkIndex] ?? '';
  const fittedFontPx = computeFittedSingleLineFontPx(displayText, style);

  return {
    cue: activeCue,
    displayText,
    chunkIndex,
    totalChunks: customChunks.length,
    fittedFontPx,
    timingPrecision: activeCue.timingSource === 'estimated_local' ? 'estimated_local' : 'planned',
  };
}
