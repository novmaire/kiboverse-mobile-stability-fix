import type {
  CoverDraftState,
  CoverSlotConfig,
  KiboverseEpisodeRecord,
} from '../types/productionLayout';
import {
  cloneJsonSafe,
  computeArrayBufferSha256,
  getEpisodeMediaBinary,
  slugifyEpisodeTitle,
} from './episodeStorage';
import {
  drawSubtitleOverlay2D,
  drawWatermarkOverlay2D,
  ensureLocalExportFontsLoaded,
  sampleCompositeFrameLuma,
} from './mp4FrameCompositor';
import {
  createMp4ExportStageSession,
  MASTER_EXPORT_HEIGHT,
  MASTER_EXPORT_WIDTH,
  type ProductionAssetResolvers,
} from './productionStageEngine';
import { stripLegacy2dReferences } from './socialCaptionGenerator';

export const COVER_EXPORT_WIDTH = MASTER_EXPORT_WIDTH; // 1080
export const COVER_EXPORT_HEIGHT = MASTER_EXPORT_HEIGHT; // 1920
export const COLLAGE_BAND_HEIGHT = COVER_EXPORT_HEIGHT / 3; // 640
export const COLLAGE_DIVIDER_PX = 4;

export interface CoverValidationIssue {
  id: string;
  severity: 'blocker' | 'warning';
  slotTarget?: 'single' | 0 | 1 | 2;
  message: string;
}

export interface CoverValidationResult {
  valid: boolean;
  issues: CoverValidationIssue[];
  outOfRangeSlotTargets: Array<'single' | 0 | 1 | 2>;
  hasEpisodeFrameSlots: boolean;
}

export interface CoverSlotRenderImage {
  source: CanvasImageSource;
  width: number;
  height: number;
}

export interface CoverCaptureProgress {
  stage: 'validating' | 'preloading' | 'capturing' | 'compositing' | 'encoding' | 'verifying';
  progressPercent: number;
  message: string;
}

export interface CoverPngExportResult {
  blob: Blob;
  downloadUrl: string;
  fileName: string;
  mimeType: 'image/png';
  width: number;
  height: number;
  byteLength: number;
  sha256: string;
  captured3dFrameCount: number;
  warnings: string[];
}

export function getActiveCoverSlots(cover: CoverDraftState): Array<{
  target: 'single' | 0 | 1 | 2;
  label: string;
  slot: CoverSlotConfig;
}> {
  if (cover.templateMode === 'collage_3') {
    return [
      { target: 0, label: 'Kolase · Adegan 1', slot: cover.collageSlots[0] },
      { target: 1, label: 'Kolase · Adegan 2', slot: cover.collageSlots[1] },
      { target: 2, label: 'Kolase · Adegan 3', slot: cover.collageSlots[2] },
    ];
  }
  return [{ target: 'single', label: 'Slot Utama (Single)', slot: cover.singleSlot }];
}

export function validateCoverSourceConfiguration(
  episode: KiboverseEpisodeRecord | null,
  cover: CoverDraftState,
  missingMediaIds: Record<string, boolean> = {}
): CoverValidationResult {
  const issues: CoverValidationIssue[] = [];
  const outOfRangeSlotTargets: Array<'single' | 0 | 1 | 2> = [];

  if (!episode) {
    issues.push({
      id: 'no-episode',
      severity: 'blocker',
      message: 'Pilih atau buat episode aktif terlebih dahulu sebelum mengekspor sampul.',
    });
    return {
      valid: false,
      issues,
      outOfRangeSlotTargets,
      hasEpisodeFrameSlots: false,
    };
  }

  const activeSlots = getActiveCoverSlots(cover);
  const maxDuration = Math.max(0, episode.durationSec || 0);
  const hasScenes = episode.scenes.some((sc) => sc.shots.length > 0) && maxDuration > 0;
  let hasEpisodeFrameSlots = false;

  for (const entry of activeSlots) {
    const { target, label, slot } = entry;
    if (slot.sourceType === 'none') {
      issues.push({
        id: `slot-none-${String(target)}`,
        severity: 'blocker',
        slotTarget: target,
        message: `${label}: pilih sumber "Frame Timecode" atau "Upload Gambar".`,
      });
      continue;
    }

    if (slot.sourceType === 'episode_frame') {
      hasEpisodeFrameSlots = true;
      if (!hasScenes) {
        issues.push({
          id: `slot-no-shots-${String(target)}`,
          severity: 'blocker',
          slotTarget: target,
          message: `${label}: episode belum memiliki adegan/shot 3D. Tambahkan shot di Storyboard atau unggah gambar.`,
        });
        continue;
      }
      if (!Number.isFinite(slot.timecodeSec) || slot.timecodeSec < 0) {
        outOfRangeSlotTargets.push(target);
        issues.push({
          id: `slot-neg-tc-${String(target)}`,
          severity: 'blocker',
          slotTarget: target,
          message: `${label}: timecode tidak valid (${slot.timecodeSec}).`,
        });
        continue;
      }
      if (slot.timecodeSec > maxDuration + 0.001) {
        outOfRangeSlotTargets.push(target);
        issues.push({
          id: `slot-oor-tc-${String(target)}`,
          severity: 'blocker',
          slotTarget: target,
          message: `${label}: timecode ${slot.timecodeSec.toFixed(1)}s melebihi durasi episode (${maxDuration.toFixed(1)}s). Gunakan tombol koreksi atau pilih shot valid.`,
        });
      }
    } else if (slot.sourceType === 'upload_image') {
      const missing = !slot.mediaId || Boolean(slot.missingMedia) || Boolean(missingMediaIds[slot.mediaId]);
      if (missing) {
        issues.push({
          id: `slot-missing-img-${String(target)}`,
          severity: 'blocker',
          slotTarget: target,
          message: `${label}: gambar "${slot.fileName || slot.mediaId || 'upload'}" hilang atau belum siap. Unggah ulang atau Restore ZIP.`,
        });
      }
    }
  }

  if (cover.templateMode === 'collage_3') {
    const epSlots = activeSlots.filter((s) => s.slot.sourceType === 'episode_frame');
    if (epSlots.length === 3) {
      const t0 = epSlots[0].slot.timecodeSec;
      const t1 = epSlots[1].slot.timecodeSec;
      const t2 = epSlots[2].slot.timecodeSec;
      if (Math.abs(t0 - t1) < 0.05 && Math.abs(t1 - t2) < 0.05) {
        issues.push({
          id: 'collage-same-timecode',
          severity: 'warning',
          message:
            'Ketiga panel Kolase memakai timecode yang sama. Pilih 3 momen berbeda untuk variasi adegan yang lebih baik.',
        });
      }
    }
  }

  const valid = !issues.some((i) => i.severity === 'blocker');
  return {
    valid,
    issues,
    outOfRangeSlotTargets,
    hasEpisodeFrameSlots,
  };
}

export async function decodeImageFromArrayBuffer(
  buffer: ArrayBuffer,
  mimeType: string
): Promise<{
  image: HTMLImageElement;
  width: number;
  height: number;
  dispose: () => void;
}> {
  const blob = new Blob([buffer], { type: mimeType || 'image/png' });
  const url = URL.createObjectURL(blob);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Gagal mendecode file gambar sampul.'));
      img.src = url;
    });
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (width <= 0 || height <= 0) {
      throw new Error('Dimensi gambar upload tidak valid (0×0).');
    }
    return {
      image,
      width,
      height,
      dispose: () => {
        URL.revokeObjectURL(url);
      },
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

export function drawImageWithCropCover(
  ctx: CanvasRenderingContext2D,
  img: CoverSlotRenderImage,
  dstX: number,
  dstY: number,
  dstW: number,
  dstH: number,
  slot: CoverSlotConfig
): void {
  const srcW = Math.max(1, img.width);
  const srcH = Math.max(1, img.height);
  const zoom =
    typeof slot.zoom === 'number' && Number.isFinite(slot.zoom)
      ? Math.max(1, Math.min(2.5, slot.zoom))
      : 1;
  const cropX =
    typeof slot.cropXPercent === 'number' && Number.isFinite(slot.cropXPercent)
      ? Math.max(0, Math.min(100, slot.cropXPercent))
      : 50;
  const cropY =
    typeof slot.cropYPercent === 'number' && Number.isFinite(slot.cropYPercent)
      ? Math.max(0, Math.min(100, slot.cropYPercent))
      : 50;

  const baseScale = Math.max(dstW / srcW, dstH / srcH);
  const scale = baseScale * zoom;
  const drawW = srcW * scale;
  const drawH = srcH * scale;
  const slackX = Math.max(0, drawW - dstW);
  const slackY = Math.max(0, drawH - dstH);
  const drawX = dstX - slackX * (cropX / 100);
  const drawY = dstY - slackY * (cropY / 100);

  ctx.save();
  ctx.beginPath();
  ctx.rect(dstX, dstY, dstW, dstH);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img.source, drawX, drawY, drawW, drawH);
  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const words = trimmed.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function compositeCoverToCanvas(
  canvas: HTMLCanvasElement,
  episode: KiboverseEpisodeRecord | null,
  cover: CoverDraftState,
  slotImages: {
    single?: CoverSlotRenderImage | null;
    collage?: [
      CoverSlotRenderImage | null,
      CoverSlotRenderImage | null,
      CoverSlotRenderImage | null,
    ];
  },
  options?: {
    isLivePreviewPlaceholder?: boolean;
  }
): void {
  if (canvas.width !== COVER_EXPORT_WIDTH) canvas.width = COVER_EXPORT_WIDTH;
  if (canvas.height !== COVER_EXPORT_HEIGHT) canvas.height = COVER_EXPORT_HEIGHT;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context tidak tersedia untuk komposit sampul.');
  }

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#0B0B0D';
  ctx.fillRect(0, 0, COVER_EXPORT_WIDTH, COVER_EXPORT_HEIGHT);

  const allowPlaceholder = Boolean(options?.isLivePreviewPlaceholder);

  // 1. Background frame(s) — Single or Kolase 3 Adegan (after ACES grading from 3D stage or uploaded sRGB image)
  if (cover.templateMode === 'collage_3') {
    const panelH = COLLAGE_BAND_HEIGHT - COLLAGE_DIVIDER_PX;
    for (let i = 0; i < 3; i += 1) {
      const y = i * COLLAGE_BAND_HEIGHT;
      const slot = cover.collageSlots[i];
      const img = slotImages.collage?.[i] ?? null;

      ctx.fillStyle = '#131318';
      ctx.fillRect(0, y, COVER_EXPORT_WIDTH, panelH);

      if (img) {
        drawImageWithCropCover(ctx, img, 0, y, COVER_EXPORT_WIDTH, panelH, slot);
      } else if (allowPlaceholder) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#8C8B86';
        ctx.font = '500 26px "JetBrains Mono", monospace';
        const msg =
          slot.sourceType === 'episode_frame'
            ? `ADEGAN ${i + 1} · TC ${slot.timecodeSec.toFixed(1)}s (Menunggu Capture 3D)`
            : slot.sourceType === 'upload_image'
            ? `ADEGAN ${i + 1} · Gambar belum siap`
            : `KOLASE ADEGAN ${i + 1}`;
        ctx.fillText(msg, COVER_EXPORT_WIDTH / 2, y + panelH / 2, 980);
        ctx.restore();
      }

      // Panel divider (#26262E)
      ctx.fillStyle = '#26262E';
      ctx.fillRect(0, y + panelH, COVER_EXPORT_WIDTH, COLLAGE_DIVIDER_PX);
    }
  } else {
    const singleImg = slotImages.single ?? null;
    if (singleImg) {
      drawImageWithCropCover(
        ctx,
        singleImg,
        0,
        0,
        COVER_EXPORT_WIDTH,
        COVER_EXPORT_HEIGHT,
        cover.singleSlot
      );
    } else if (allowPlaceholder) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#8C8B86';
      ctx.font = '500 28px "JetBrains Mono", monospace';
      const msg =
        cover.singleSlot.sourceType === 'episode_frame'
          ? `FRAME EPISODE · TC ${cover.singleSlot.timecodeSec.toFixed(1)}s (Capture 3D...)`
          : cover.singleSlot.sourceType === 'upload_image'
          ? 'Gambar upload belum siap'
          : 'Pilih Frame Timecode atau Upload Gambar';
      ctx.fillText(msg, COVER_EXPORT_WIDTH / 2, 460, 960);
      ctx.restore();
    }
  }

  // 2. Scrim gradient matching P1.6 SVG (#kiboverse-cover-scrim)
  const scrim = ctx.createLinearGradient(0, 0, 0, COVER_EXPORT_HEIGHT);
  scrim.addColorStop(0, 'rgba(11, 11, 13, 0.45)');
  scrim.addColorStop(0.48, 'rgba(11, 11, 13, 0.35)');
  scrim.addColorStop(1, 'rgba(11, 11, 13, 0.72)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, 0, COVER_EXPORT_WIDTH, COVER_EXPORT_HEIGHT);

  // 3. Optional video subtitle overlay (OFF by default so cover title remains clean)
  if (cover.includeVideoSubtitle && episode) {
    const subTime =
      cover.templateMode === 'collage_3'
        ? cover.collageSlots[0].sourceType === 'episode_frame'
          ? cover.collageSlots[0].timecodeSec
          : 0
        : cover.singleSlot.sourceType === 'episode_frame'
        ? cover.singleSlot.timecodeSec
        : 0;
    drawSubtitleOverlay2D(ctx, episode, subTime);
  }

  // 4. Watermark @kiboverse (white top-right, toggleable)
  drawWatermarkOverlay2D(ctx, Boolean(cover.showWatermark));

  // 5. Cover Identity Typography (Fraunces semibold white + Gold #F6C453 subtitle + optional tagline)
  const displayTitle = stripLegacy2dReferences(cover.title.trim()) || 'Judul Cerita';
  const displaySubtitle =
    stripLegacy2dReferences(cover.goldSubtitle.trim()) || 'Subjudul Episode';
  const displayTagline = stripLegacy2dReferences(cover.tagline.trim());

  const titleFontCss =
    cover.titleFont === 'Plus Jakarta Sans'
      ? '700'
      : '600';
  const titleFontFamily =
    cover.titleFont === 'Plus Jakarta Sans'
      ? '"Plus Jakarta Sans", sans-serif'
      : '"Fraunces", Georgia, serif';

  const titleFontPx = Math.round(
    (76 * Math.max(50, Math.min(200, cover.titleSizePercent || 100))) / 100
  );
  const subtitleFontPx = Math.round(
    (40 * Math.max(50, Math.min(200, cover.subtitleSizePercent || 100))) / 100
  );
  const textX = Math.round(
    (COVER_EXPORT_WIDTH * Math.max(10, Math.min(90, cover.textPosXPercent || 50))) / 100
  );
  const textY = Math.round(
    (COVER_EXPORT_HEIGHT * Math.max(15, Math.min(85, cover.textPosYPercent || 50))) / 100
  );

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Wrap title cleanly inside 940px safe width
  ctx.font = `${titleFontCss} ${titleFontPx}px ${titleFontFamily}`;
  const titleLines = wrapTextLines(ctx, displayTitle, 940);
  const titleLineHeight = Math.round(titleFontPx * 1.14);
  const titleTopOffset = ((titleLines.length - 1) * titleLineHeight) / 2;

  for (let i = 0; i < titleLines.length; i += 1) {
    const ly = textY - titleTopOffset + i * titleLineHeight;
    ctx.strokeStyle = '#0B0B0D';
    ctx.lineWidth = 10;
    ctx.strokeText(titleLines[i], textX, ly, 960);
    ctx.fillStyle = cover.titleColor || '#F8F7F4';
    ctx.fillText(titleLines[i], textX, ly, 960);
  }

  const afterTitleBottom = textY + titleTopOffset + titleFontPx * 0.52;

  // Gold subtitle (#F6C453)
  ctx.font = `700 ${subtitleFontPx}px "Plus Jakarta Sans", sans-serif`;
  const subLines = wrapTextLines(ctx, displaySubtitle, 920);
  const subLineHeight = Math.round(subtitleFontPx * 1.22);
  let cursorY = afterTitleBottom + subtitleFontPx * 0.55 + 16;
  for (let i = 0; i < subLines.length; i += 1) {
    ctx.strokeStyle = '#0B0B0D';
    ctx.lineWidth = 7;
    ctx.strokeText(subLines[i], textX, cursorY, 940);
    ctx.fillStyle = cover.subtitleColor || '#F6C453';
    ctx.fillText(subLines[i], textX, cursorY, 940);
    cursorY += subLineHeight;
  }

  // Optional tagline
  if (displayTagline) {
    ctx.font = '500 28px "Plus Jakarta Sans", sans-serif';
    const tagY = cursorY + 12;
    ctx.strokeStyle = '#0B0B0D';
    ctx.lineWidth = 5;
    ctx.strokeText(displayTagline, textX, tagY, 920);
    ctx.fillStyle = '#F4F3EF';
    ctx.fillText(displayTagline, textX, tagY, 920);
  }

  ctx.restore();
}

export interface Captured3DCoverFrame {
  key: string;
  timecodeSec: number;
  blob: Blob;
  objectUrl: string;
  width: number;
  height: number;
  meanLuma: number;
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new DOMException('Proses sampul dibatalkan.', 'AbortError');
  }
}

export async function captureEpisodeCover3DFrames(params: {
  episode: KiboverseEpisodeRecord;
  resolvers: ProductionAssetResolvers;
  requests: Array<{ key: string; timecodeSec: number }>;
  signal?: AbortSignal;
  onProgress?: (pct: number, detail: string) => void;
}): Promise<{
  frames: Map<string, Captured3DCoverFrame>;
  warnings: string[];
}> {
  const { episode, resolvers, requests, signal, onProgress } = params;
  const frames = new Map<string, Captured3DCoverFrame>();
  const warnings: string[] = [];

  if (requests.length === 0) {
    return { frames, warnings };
  }

  throwIfAborted(signal);
  const frozenEpisode = cloneJsonSafe(episode);

  onProgress?.(10, 'Menyiapkan stage 3D produksi...');
  const stageSession = createMp4ExportStageSession(frozenEpisode, resolvers, {
    allowSoftwareFallback: true,
  });

  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = COVER_EXPORT_WIDTH;
  tmpCanvas.height = COVER_EXPORT_HEIGHT;
  const tmpCtx = tmpCanvas.getContext('2d');

  try {
    if (!tmpCtx) {
      throw new Error('Gagal membuat canvas 2D sementara untuk capture frame 3D.');
    }

    onProgress?.(18, 'Memuat model karakter, rambut GLB & lokasi 3D...');
    const preloadSummary = await stageSession.preloadAllAssets(25000, (loaded, total, detail) => {
      const ratio = total > 0 ? loaded / total : 1;
      onProgress?.(Math.round(18 + ratio * 32), detail);
    });
    throwIfAborted(signal);

    if (preloadSummary.missingActorAssets.length > 0) {
      warnings.push(
        `Aset pemeran belum lengkap: ${preloadSummary.missingActorAssets.join('; ')}`
      );
    }
    if (preloadSummary.missingWorldAssets.length > 0) {
      warnings.push(
        `Aset dunia 3D belum lengkap: ${preloadSummary.missingWorldAssets.join('; ')}`
      );
    }

    // Deduplicate only by timecode within the same render pass, but emit independent Blob/Canvas per request key
    const renderedByTc = new Map<
      string,
      { blob: Blob; meanLuma: number }
    >();

    for (let i = 0; i < requests.length; i += 1) {
      const req = requests[i];
      throwIfAborted(signal);

      const tcKey = req.timecodeSec.toFixed(3);
      let rendered = renderedByTc.get(tcKey);

      if (!rendered) {
        const pct = Math.round(52 + ((i + 0.5) / requests.length) * 38);
        onProgress?.(pct, `Merender frame 3D pada ${req.timecodeSec.toFixed(1)}s...`);

        await stageSession.renderFrameAtTimecode(req.timecodeSec, 15000);
        throwIfAborted(signal);

        tmpCtx.clearRect(0, 0, COVER_EXPORT_WIDTH, COVER_EXPORT_HEIGHT);
        tmpCtx.drawImage(
          stageSession.canvas,
          0,
          0,
          COVER_EXPORT_WIDTH,
          COVER_EXPORT_HEIGHT
        );

        let luma = sampleCompositeFrameLuma(tmpCtx);
        if (luma.isLikelyBlack) {
          // Single deterministic retry after yielding to GPU pipeline
          await new Promise((r) => window.setTimeout(r, 40));
          throwIfAborted(signal);
          await stageSession.renderFrameAtTimecode(req.timecodeSec, 15000);
          tmpCtx.clearRect(0, 0, COVER_EXPORT_WIDTH, COVER_EXPORT_HEIGHT);
          tmpCtx.drawImage(
            stageSession.canvas,
            0,
            0,
            COVER_EXPORT_WIDTH,
            COVER_EXPORT_HEIGHT
          );
          luma = sampleCompositeFrameLuma(tmpCtx);
          if (luma.isLikelyBlack) {
            throw new Error(
              `Capture frame 3D pada ${req.timecodeSec.toFixed(1)}s menghasilkan frame kosong/hitam. Periksa pencahayaan atau kamera shot.`
            );
          }
        }

        const blob = await new Promise<Blob>((resolve, reject) => {
          tmpCanvas.toBlob(
            (b) => {
              if (!b || b.size === 0) {
                reject(new Error(`Gagal menyalin frame 3D pada ${req.timecodeSec.toFixed(1)}s.`));
                return;
              }
              resolve(b);
            },
            'image/png',
            1.0
          );
        });
        rendered = { blob, meanLuma: luma.meanLuma };
        renderedByTc.set(tcKey, rendered);
      }

      // Independent Blob copy & ObjectURL per slot key so panels never share mutable buffers
      const independentBlob = rendered.blob.slice(0, rendered.blob.size, 'image/png');
      const objectUrl = URL.createObjectURL(independentBlob);
      frames.set(req.key, {
        key: req.key,
        timecodeSec: req.timecodeSec,
        blob: independentBlob,
        objectUrl,
        width: COVER_EXPORT_WIDTH,
        height: COVER_EXPORT_HEIGHT,
        meanLuma: rendered.meanLuma,
      });
    }

    return { frames, warnings };
  } catch (err) {
    for (const f of frames.values()) {
      URL.revokeObjectURL(f.objectUrl);
    }
    frames.clear();
    throw err;
  } finally {
    tmpCanvas.width = 1;
    tmpCanvas.height = 1;
    stageSession.dispose();
  }
}

export function validatePngSignatureAndHeader(bytes: Uint8Array): {
  width: number;
  height: number;
} {
  if (bytes.byteLength < 24) {
    throw new Error('File PNG hasil ekspor terlalu kecil atau korup.');
  }
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i += 1) {
    if (bytes[i] !== sig[i]) {
      throw new Error('Signature file bukan PNG yang valid.');
    }
  }
  // Verify IHDR chunk type at offset 12..15
  if (
    bytes[12] !== 0x49 ||
    bytes[13] !== 0x48 ||
    bytes[14] !== 0x44 ||
    bytes[15] !== 0x52
  ) {
    throw new Error('Header IHDR PNG tidak ditemukan.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width !== COVER_EXPORT_WIDTH || height !== COVER_EXPORT_HEIGHT) {
    throw new Error(
      `Dimensi PNG tidak sesuai standar (${width}×${height}, wajib 1080×1920).`
    );
  }
  return { width, height };
}

export async function verifyDecodedPngBlob(blob: Blob): Promise<{
  width: number;
  height: number;
  bytes: Uint8Array;
}> {
  if (!blob || blob.size === 0) {
    throw new Error('Output PNG kosong (0 bytes).');
  }
  const ab = await blob.arrayBuffer();
  const bytes = new Uint8Array(ab);
  const headerDims = validatePngSignatureAndHeader(bytes);

  const url = URL.createObjectURL(blob);
  try {
    const decoded = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        resolve({ width: w, height: h });
      };
      img.onerror = () => reject(new Error('File PNG hasil gagal didecode ulang oleh browser.'));
      img.src = url;
    });
    if (decoded.width !== COVER_EXPORT_WIDTH || decoded.height !== COVER_EXPORT_HEIGHT) {
      throw new Error(
        `Hasil decode PNG tidak 1080×1920 (${decoded.width}×${decoded.height}).`
      );
    }
    return { width: headerDims.width, height: headerDims.height, bytes };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportCoverPng1080x1920(params: {
  episode: KiboverseEpisodeRecord;
  cover: CoverDraftState;
  resolvers: ProductionAssetResolvers;
  signal?: AbortSignal;
  onProgress?: (snap: CoverCaptureProgress) => void;
}): Promise<CoverPngExportResult> {
  const { episode, cover, resolvers, signal, onProgress } = params;

  onProgress?.({
    stage: 'validating',
    progressPercent: 5,
    message: 'Memvalidasi sumber frame & konfigurasi sampul...',
  });

  const frozenEpisode = cloneJsonSafe(episode);
  const frozenCover = cloneJsonSafe(cover);
  const validation = validateCoverSourceConfiguration(frozenEpisode, frozenCover);
  if (!validation.valid) {
    const firstBlocker = validation.issues.find((i) => i.severity === 'blocker');
    throw new Error(firstBlocker?.message || 'Konfigurasi sumber sampul belum valid.');
  }

  throwIfAborted(signal);
  await ensureLocalExportFontsLoaded(8000);
  throwIfAborted(signal);

  const warnings: string[] = validation.issues
    .filter((i) => i.severity === 'warning')
    .map((i) => i.message);

  const activeSlots = getActiveCoverSlots(frozenCover);
  const frameRequests: Array<{ key: string; timecodeSec: number }> = [];
  const uploadedDisposers: Array<() => void> = [];
  const slotImageMap = new Map<string, CoverSlotRenderImage>();

  const masterCanvas = document.createElement('canvas');
  masterCanvas.width = COVER_EXPORT_WIDTH;
  masterCanvas.height = COVER_EXPORT_HEIGHT;

  try {
    // 1. Load uploaded images from IndexedDB without modifying originals
    for (const entry of activeSlots) {
      const key = String(entry.target);
      if (entry.slot.sourceType === 'episode_frame') {
        frameRequests.push({ key, timecodeSec: entry.slot.timecodeSec });
      } else if (entry.slot.sourceType === 'upload_image' && entry.slot.mediaId) {
        const bin = await getEpisodeMediaBinary(entry.slot.mediaId);
        if (!bin || !bin.buffer || bin.buffer.byteLength === 0) {
          throw new Error(
            `Gambar upload "${entry.slot.fileName || entry.slot.mediaId}" tidak ditemukan di storage lokal.`
          );
        }
        const decoded = await decodeImageFromArrayBuffer(
          bin.buffer,
          bin.mimeType || 'image/png'
        );
        uploadedDisposers.push(decoded.dispose);
        slotImageMap.set(key, {
          source: decoded.image,
          width: decoded.width,
          height: decoded.height,
        });
      }
    }

    throwIfAborted(signal);

    // 2. Capture actual 3D frames via P3.2 productionStageEngine if any slot uses episode_frame
    let captured3dFrameCount = 0;
    if (frameRequests.length > 0) {
      const captureRes = await captureEpisodeCover3DFrames({
        episode: frozenEpisode,
        resolvers,
        requests: frameRequests,
        signal,
        onProgress: (pct, detail) => {
          onProgress?.({
            stage: pct < 50 ? 'preloading' : 'capturing',
            progressPercent: pct,
            message: detail,
          });
        },
      });
      warnings.push(...captureRes.warnings);

      for (const [key, cap] of captureRes.frames.entries()) {
        const decoded = await new Promise<{
          image: HTMLImageElement;
          dispose: () => void;
        }>((resolve, reject) => {
          const img = new Image();
          img.onload = () =>
            resolve({
              image: img,
              dispose: () => URL.revokeObjectURL(cap.objectUrl),
            });
          img.onerror = () => {
            URL.revokeObjectURL(cap.objectUrl);
            reject(new Error('Gagal membaca buffer frame 3D yang dirender.'));
          };
          img.src = cap.objectUrl;
        });
        uploadedDisposers.push(decoded.dispose);
        slotImageMap.set(key, {
          source: decoded.image,
          width: cap.width,
          height: cap.height,
        });
        captured3dFrameCount += 1;
      }
    }

    throwIfAborted(signal);
    onProgress?.({
      stage: 'compositing',
      progressPercent: 90,
      message: 'Mengomposit sampul 1080 × 1920, judul putih-emas & watermark...',
    });

    const masterCtx = masterCanvas.getContext('2d');
    if (!masterCtx) {
      throw new Error('Gagal memperoleh context 2D master 1080×1920.');
    }

    compositeCoverToCanvas(
      masterCanvas,
      frozenEpisode,
      frozenCover,
      {
        single: slotImageMap.get('single') ?? null,
        collage: [
          slotImageMap.get('0') ?? null,
          slotImageMap.get('1') ?? null,
          slotImageMap.get('2') ?? null,
        ],
      },
      { isLivePreviewPlaceholder: false }
    );

    const finalLuma = sampleCompositeFrameLuma(masterCtx);
    if (finalLuma.isLikelyBlack) {
      throw new Error(
        'Hasil komposit sampul terlalu gelap/kosong. Periksa sumber frame atau pencahayaan episode.'
      );
    }

    throwIfAborted(signal);
    onProgress?.({
      stage: 'encoding',
      progressPercent: 94,
      message: 'Meng-encode PNG aktual 1080 × 1920...',
    });

    const rawBlob = await new Promise<Blob>((resolve, reject) => {
      masterCanvas.toBlob(
        (b) => {
          if (!b || b.size === 0) {
            reject(new Error('Browser gagal meng-encode canvas master menjadi PNG.'));
            return;
          }
          resolve(b);
        },
        'image/png',
        1.0
      );
    });

    throwIfAborted(signal);
    onProgress?.({
      stage: 'verifying',
      progressPercent: 98,
      message: 'Memvalidasi signature PNG & dimensi 1080 × 1920...',
    });

    const verified = await verifyDecodedPngBlob(rawBlob);
    const pngArrayBuffer = verified.bytes.slice().buffer;
    const pngBlob = new Blob([pngArrayBuffer], { type: 'image/png' });
    const sha256 = await computeArrayBufferSha256(pngArrayBuffer);
    const slug = slugifyEpisodeTitle(
      frozenEpisode.slug || frozenEpisode.title || frozenEpisode.episodeId
    );
    const fileName = `${slug}-cover-1080x1920.png`;
    const downloadUrl = URL.createObjectURL(pngBlob);

    onProgress?.({
      stage: 'verifying',
      progressPercent: 100,
      message: 'Sampul PNG 1080 × 1920 siap diunduh.',
    });

    return {
      blob: pngBlob,
      downloadUrl,
      fileName,
      mimeType: 'image/png',
      width: verified.width,
      height: verified.height,
      byteLength: pngBlob.size,
      sha256,
      captured3dFrameCount,
      warnings: Array.from(new Set(warnings)),
    };
  } finally {
    for (const dispose of uploadedDisposers) {
      try {
        dispose();
      } catch {
        // ignore
      }
    }
    masterCanvas.width = 1;
    masterCanvas.height = 1;
  }
}
