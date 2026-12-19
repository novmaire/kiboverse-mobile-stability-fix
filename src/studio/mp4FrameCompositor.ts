import type {
  CoverDraftState,
  KiboverseEpisodeRecord,
  SubtitleStyleConfig,
} from '../types/productionLayout';
import {
  SUBTITLE_CANVAS_HEIGHT,
  SUBTITLE_CANVAS_WIDTH,
  resolveActiveSubtitleCueAndChunk,
} from './subtitleEngine';
import { stripLegacy2dReferences } from './socialCaptionGenerator';

export interface Mp4FrameOverlayOptions {
  includeWatermark: boolean;
  includeStoryTitleOverlay: boolean;
}

export interface CanvasLumaSampleResult {
  meanLuma: number;
  maxLuma: number;
  nonBlackRatio: number;
  isLikelyBlack: boolean;
}

let fontsWarmPromise: Promise<void> | null = null;

/**
 * Waits for locally bundled Kiboverse fonts (Poppins 800, JetBrains Mono 600, Fraunces 700,
 * Plus Jakarta Sans 700) to finish loading into document.fonts before 2D frame compositing.
 */
export async function ensureLocalExportFontsLoaded(timeoutMs = 8000): Promise<{
  poppins800Ready: boolean;
  mono600Ready: boolean;
  frauncesReady: boolean;
}> {
  if (typeof document === 'undefined' || !('fonts' in document)) {
    return { poppins800Ready: false, mono600Ready: false, frauncesReady: false };
  }

  if (!fontsWarmPromise) {
    fontsWarmPromise = (async () => {
      try {
        await Promise.race([
          Promise.allSettled([
            document.fonts.load('normal 800 59px "Poppins"', 'DI DUNIA INI ADA ATURAN ANEH'),
            document.fonts.load('italic 800 59px "Poppins"', 'DIALOG'),
            document.fonts.load('600 32px "JetBrains Mono"', '@kiboverse'),
            document.fonts.load('600 76px "Fraunces"', 'Judul Cerita'),
            document.fonts.load('700 76px "Fraunces"', 'Judul Cerita'),
            document.fonts.load('700 40px "Plus Jakarta Sans"', 'Subjudul Episode'),
            document.fonts.ready,
          ]),
          new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
        ]);
      } catch {
        // Ignore non-fatal font loading warnings; fallback measurement below reports status honestly
      }
    })();
  }

  await fontsWarmPromise;

  const poppins800Ready =
    typeof document.fonts.check === 'function'
      ? document.fonts.check('800 58px "Poppins"', 'AB')
      : true;
  const mono600Ready =
    typeof document.fonts.check === 'function'
      ? document.fonts.check('600 32px "JetBrains Mono"', '@kiboverse')
      : true;
  const frauncesReady =
    typeof document.fonts.check === 'function'
      ? document.fonts.check('600 76px "Fraunces"', 'Ab')
      : true;

  return { poppins800Ready, mono600Ready, frauncesReady };
}

function drawCenteredTextWithLetterSpacing(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  centerY: number,
  letterSpacingPx: number,
  mode: 'stroke' | 'fill'
): void {
  if (!text) return;
  const spacing = Number.isFinite(letterSpacingPx) ? letterSpacingPx : 0;
  if (Math.abs(spacing) < 0.05 || text.length <= 1) {
    if (mode === 'stroke') {
      ctx.strokeText(text, centerX, centerY);
    } else {
      ctx.fillText(text, centerX, centerY);
    }
    return;
  }

  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth =
    widths.reduce((acc, w) => acc + w, 0) + spacing * Math.max(0, chars.length - 1);
  let cursorX = centerX - totalWidth * 0.5;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (mode === 'stroke') {
      ctx.strokeText(ch, cursorX, centerY);
    } else {
      ctx.fillText(ch, cursorX, centerY);
    }
    cursorX += widths[i] + spacing;
  }
  ctx.textAlign = prevAlign;
}

export function drawSubtitleOverlay2D(
  ctx: CanvasRenderingContext2D,
  episode: KiboverseEpisodeRecord,
  timeSec: number,
  styleOverride?: SubtitleStyleConfig
): { displayText: string; chunkIndex: number } {
  const style = styleOverride ?? episode.subtitleConfig;
  const resolved = resolveActiveSubtitleCueAndChunk(episode.cues, timeSec, style);
  const subText = resolved.displayText;
  if (!subText) {
    return { displayText: '', chunkIndex: resolved.chunkIndex };
  }

  const subX = (style.positionXPercent / 100) * SUBTITLE_CANVAS_WIDTH;
  const subY = (style.positionYPercent / 100) * SUBTITLE_CANVAS_HEIGHT;
  const subFontPx = resolved.fittedFontPx;
  const fillHex = style.goldAccentEnabled ? '#F6C453' : style.textColor || '#FFFFFF';

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Optional subtle box ONLY when user explicitly increases backgroundOpacity > 0
  if (style.backgroundOpacity > 0) {
    const bgW = Math.min(960, Math.max(280, subText.length * subFontPx * 0.84));
    const bgH = subFontPx * 1.44;
    const x = subX - bgW * 0.5;
    const y = subY - bgH * 0.5;
    const r = 16;
    ctx.globalAlpha = Math.max(0, Math.min(1, style.backgroundOpacity));
    ctx.fillStyle = style.backgroundColor === 'transparent' ? '#0B0B0D' : style.backgroundColor;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + bgW - r, y);
    ctx.quadraticCurveTo(x + bgW, y, x + bgW, y + r);
    ctx.lineTo(x + bgW, y + bgH - r);
    ctx.quadraticCurveTo(x + bgW, y + bgH, x + bgW - r, y + bgH);
    ctx.lineTo(x + r, y + bgH);
    ctx.quadraticCurveTo(x, y + bgH, x, y + bgH - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  const fontStyle = style.fontStyle === 'italic' ? 'italic' : 'normal';
  const fontWeight = style.fontWeight || 800;
  const fontFamily = style.fontFamily || 'Poppins';
  ctx.font = `${fontStyle} ${fontWeight} ${subFontPx}px "${fontFamily}", sans-serif`;

  // Layer 1 (Back): Outer stroke drawn FIRST at 2x strokeWidth so outward extension matches outlineWidthPx
  if (style.outlineWidthPx > 0) {
    if (style.shadowEnabled) {
      ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
      ctx.shadowBlur = 4;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 4;
    }
    ctx.strokeStyle = style.outlineColor || '#000000';
    ctx.lineWidth = style.outlineWidthPx * 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    drawCenteredTextWithLetterSpacing(
      ctx,
      subText,
      subX,
      subY,
      style.letterSpacingPx || 0,
      'stroke'
    );
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  }

  // Layer 2 (Front): Crisp intact text fill drawn ON TOP of stroke
  ctx.fillStyle = fillHex;
  drawCenteredTextWithLetterSpacing(
    ctx,
    subText,
    subX,
    subY,
    style.letterSpacingPx || 0,
    'fill'
  );
  ctx.restore();

  return { displayText: subText, chunkIndex: resolved.chunkIndex };
}

export function drawStoryTitleOverlay2D(
  ctx: CanvasRenderingContext2D,
  cover: CoverDraftState,
  timeSec: number,
  totalDurationSec: number
): void {
  const titleText = stripLegacy2dReferences((cover.title || '').trim());
  const subText = stripLegacy2dReferences((cover.goldSubtitle || '').trim());
  if (!titleText && !subText) return;

  // Render clean opening title card overlay in the opening window (0..min(2.6s, duration))
  const windowEnd = Math.min(2.6, Math.max(0.6, totalDurationSec * 0.45));
  if (timeSec < 0 || timeSec > windowEnd) return;

  const titleFontFamily =
    cover.titleFont === 'Plus Jakarta Sans'
      ? '"Plus Jakarta Sans", sans-serif'
      : '"Fraunces", serif';
  const titleFontPx = Math.round(
    (64 * Math.max(50, Math.min(180, cover.titleSizePercent || 100))) / 100
  );
  const subtitleFontPx = Math.round(
    (34 * Math.max(50, Math.min(180, cover.subtitleSizePercent || 100))) / 100
  );
  const x = Math.round((SUBTITLE_CANVAS_WIDTH * Math.max(15, Math.min(85, cover.textPosXPercent || 50))) / 100);
  const y = Math.round((SUBTITLE_CANVAS_HEIGHT * Math.max(14, Math.min(34, cover.textPosYPercent * 0.45 || 20))) / 100);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  if (titleText) {
    ctx.font = `700 ${titleFontPx}px ${titleFontFamily}`;
    ctx.strokeStyle = '#0B0B0D';
    ctx.lineWidth = 10;
    ctx.strokeText(titleText, x, y, 940);
    ctx.fillStyle = cover.titleColor || '#F8F7F4';
    ctx.fillText(titleText, x, y, 940);
  }
  if (subText) {
    const sy = y + subtitleFontPx + 24;
    ctx.font = `700 ${subtitleFontPx}px "Plus Jakarta Sans", sans-serif`;
    ctx.strokeStyle = '#0B0B0D';
    ctx.lineWidth = 7;
    ctx.strokeText(subText, x, sy, 920);
    ctx.fillStyle = cover.subtitleColor || '#F6C453';
    ctx.fillText(subText, x, sy, 920);
  }
  ctx.restore();
}

export function drawWatermarkOverlay2D(
  ctx: CanvasRenderingContext2D,
  enabled: boolean
): void {
  if (!enabled) return;
  ctx.save();
  ctx.font = '600 32px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(11, 11, 13, 0.85)';
  ctx.lineWidth = 5;
  ctx.strokeText('@kiboverse', 1016, 96);
  ctx.fillStyle = '#F8F7F4';
  ctx.fillText('@kiboverse', 1016, 96);
  ctx.restore();
}

/**
 * Composites one exact post-ACES 1080 × 1920 master frame:
 * 1. Raw WebGL stage canvas (no UI/playhead/camera HUD)
 * 2. Optional Story Title Overlay (only when user enables it)
 * 3. Permanent Kiboverse Subtitle (Poppins 800 UPPERCASE #FFFFFF, 4px outer stroke first)
 * 4. Optional @kiboverse Watermark (active when episode.coverConfig.showWatermark && toggle)
 */
export function compositeExportFrame2D(
  ctx: CanvasRenderingContext2D,
  webglCanvas: CanvasImageSource,
  episode: KiboverseEpisodeRecord,
  timeSec: number,
  options: Mp4FrameOverlayOptions
): { subtitleText: string; chunkIndex: number } {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#0B0B0D';
  ctx.fillRect(0, 0, SUBTITLE_CANVAS_WIDTH, SUBTITLE_CANVAS_HEIGHT);
  ctx.drawImage(webglCanvas, 0, 0, SUBTITLE_CANVAS_WIDTH, SUBTITLE_CANVAS_HEIGHT);
  ctx.restore();

  if (options.includeStoryTitleOverlay) {
    drawStoryTitleOverlay2D(ctx, episode.coverConfig, timeSec, episode.durationSec);
  }

  const subRes = drawSubtitleOverlay2D(ctx, episode, timeSec);
  drawWatermarkOverlay2D(
    ctx,
    Boolean(episode.coverConfig?.showWatermark && options.includeWatermark)
  );

  return {
    subtitleText: subRes.displayText,
    chunkIndex: subRes.chunkIndex,
  };
}

/**
 * Fast 16×16 deterministic pixel sample on the 1080×1920 composite frame to guard against
 * black-frame / lost-WebGL-context captures before sending bytes to encoder.
 */
export function sampleCompositeFrameLuma(
  ctx: CanvasRenderingContext2D
): CanvasLumaSampleResult {
  const stepX = Math.floor(SUBTITLE_CANVAS_WIDTH / 16);
  const stepY = Math.floor(SUBTITLE_CANVAS_HEIGHT / 16);
  let sumLuma = 0;
  let maxLuma = 0;
  let nonBlackCount = 0;
  let total = 0;

  for (let gy = 0; gy < 16; gy += 1) {
    const py = Math.min(SUBTITLE_CANVAS_HEIGHT - 1, Math.floor((gy + 0.5) * stepY));
    const row = ctx.getImageData(0, py, SUBTITLE_CANVAS_WIDTH, 1).data;
    for (let gx = 0; gx < 16; gx += 1) {
      const px = Math.min(SUBTITLE_CANVAS_WIDTH - 1, Math.floor((gx + 0.5) * stepX));
      const idx = px * 4;
      const luma = 0.2126 * row[idx] + 0.7152 * row[idx + 1] + 0.0722 * row[idx + 2];
      sumLuma += luma;
      if (luma > maxLuma) maxLuma = luma;
      if (luma > 3.5) nonBlackCount += 1;
      total += 1;
    }
  }

  const meanLuma = total > 0 ? Number((sumLuma / total).toFixed(2)) : 0;
  const nonBlackRatio = total > 0 ? Number((nonBlackCount / total).toFixed(3)) : 0;
  return {
    meanLuma,
    maxLuma: Number(maxLuma.toFixed(2)),
    nonBlackRatio,
    isLikelyBlack: maxLuma < 4 && meanLuma < 2,
  };
}
