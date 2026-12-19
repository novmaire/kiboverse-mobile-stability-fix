import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Crop,
  Download,
  ImagePlus,
  Loader2,
  RefreshCw,
  RotateCcw,
  Share2,
  Sparkles,
  Square,
  Type,
} from 'lucide-react';
import {
  captureEpisodeCover3DFrames,
  compositeCoverToCanvas,
  COVER_EXPORT_HEIGHT,
  COVER_EXPORT_WIDTH,
  decodeImageFromArrayBuffer,
  exportCoverPng1080x1920,
  validateCoverSourceConfiguration,
  type CoverCaptureProgress,
  type CoverPngExportResult,
  type CoverSlotRenderImage,
} from '../studio/coverExportEngine';
import {
  computeArrayBufferSha256,
  generateUniqueEntityId,
  getEpisodeMediaBinary,
  saveEpisodeMediaBinary,
} from '../studio/episodeStorage';
import { ensureLocalExportFontsLoaded } from '../studio/mp4FrameCompositor';
import type { ProductionAssetResolvers } from '../studio/productionStageEngine';
import {
  formatSocialCaptionForClipboard,
  generateSocialCaptionsForEpisode,
  stripLegacy2dReferences,
} from '../studio/socialCaptionGenerator';
import {
  formatTimecodeMs,
  INITIAL_COVER_DRAFT,
  type CoverDraftState,
  type CoverSlotConfig,
  type CoverTemplateMode,
  type KiboverseEpisodeRecord,
  type SocialCaptionsState,
  type SocialPlatformKey,
} from '../types/productionLayout';

interface SampulViewProps {
  activeEpisode: KiboverseEpisodeRecord | null;
  draft: CoverDraftState;
  socialCaptions: SocialCaptionsState;
  resolvers: ProductionAssetResolvers;
  onChangeDraft: (next: CoverDraftState) => void;
  onChangeSocialCaptions: (next: SocialCaptionsState) => void;
}

interface CachedPreviewFrame {
  key: string;
  image: HTMLImageElement;
  objectUrl: string;
  width: number;
  height: number;
}

const VALID_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_PREVIEW_FRAME_CACHE = 12;

async function validateImageMagic(bytes: Uint8Array, fileName: string): Promise<string | null> {
  if (bytes.byteLength < 12) return 'File gambar kosong atau rusak.';
  const isPng =
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp =
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50;
  if (isPng || isJpg || isWebp) return null;
  return `File "${fileName}" bukan gambar PNG, JPG, atau WEBP yang valid.`;
}

function formatCoverBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function canShareFilesInBrowser(fileName: string): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare !== 'function' || typeof File === 'undefined') return false;
  try {
    const probe = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], fileName, {
      type: 'image/png',
    });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export function SampulView({
  activeEpisode,
  draft,
  socialCaptions,
  resolvers,
  onChangeDraft,
  onChangeSocialCaptions,
}: SampulViewProps) {
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameCacheRef = useRef<Map<string, CachedPreviewFrame>>(new Map());
  const previewAbortRef = useRef<AbortController | null>(null);
  const previewSeqRef = useRef(0);
  const exportAbortRef = useRef<AbortController | null>(null);
  const exportLockRef = useRef(false);
  const exportResultRef = useRef<CoverPngExportResult | null>(null);

  const [platformTab, setPlatformTab] = useState<SocialPlatformKey>('facebook');
  const [uploadedImages, setUploadedImages] = useState<Record<string, CoverSlotRenderImage>>({});
  const [missingMediaIds, setMissingMediaIds] = useState<Record<string, boolean>>({});
  const [fontsReadyTick, setFontsReadyTick] = useState(0);
  const [previewFrameTick, setPreviewFrameTick] = useState(0);
  const [previewCapturing, setPreviewCapturing] = useState(false);
  const [previewCapturePct, setPreviewCapturePct] = useState(0);
  const [previewCaptureMsg, setPreviewCaptureMsg] = useState<string | null>(null);
  const [previewCaptureError, setPreviewCaptureError] = useState<string | null>(null);
  const [forceCaptureNonce, setForceCaptureNonce] = useState(0);

  const [exportBusy, setExportBusy] = useState(false);
  const [exportProgress, setExportProgress] = useState<CoverCaptureProgress | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<CoverPngExportResult | null>(null);
  const [shareBusy, setShareBusy] = useState(false);

  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [copiedPlatform, setCopiedPlatform] = useState<SocialPlatformKey | null>(null);

  const episodeSignature = activeEpisode
    ? `${activeEpisode.episodeId}:${activeEpisode.timestamps?.updatedAt ?? 0}:${activeEpisode.durationSec}`
    : 'none';

  const trackedMediaIds = useMemo(() => {
    const ids = new Set<string>();
    if (draft.singleSlot.mediaId) ids.add(draft.singleSlot.mediaId);
    for (const sl of draft.collageSlots) {
      if (sl.mediaId) ids.add(sl.mediaId);
    }
    return Array.from(ids);
  }, [draft.singleSlot.mediaId, draft.collageSlots]);

  // Warm local Fraunces 600, Plus Jakarta Sans 700, JetBrains Mono 600, Poppins 800
  useEffect(() => {
    let active = true;
    void ensureLocalExportFontsLoaded(8000).then(() => {
      if (active) setFontsReadyTick((n) => n + 1);
    });
    return () => {
      active = false;
    };
  }, []);

  // Cleanup frame cache and export URL on unmount
  useEffect(() => {
    const cache = frameCacheRef.current;
    return () => {
      previewAbortRef.current?.abort();
      exportAbortRef.current?.abort();
      for (const entry of cache.values()) {
        URL.revokeObjectURL(entry.objectUrl);
      }
      cache.clear();
      if (exportResultRef.current?.downloadUrl) {
        URL.revokeObjectURL(exportResultRef.current.downloadUrl);
        exportResultRef.current = null;
      }
    };
  }, []);

  // Load & decode uploaded images from IndexedDB without modifying originals
  useEffect(() => {
    let cancelled = false;
    const disposers: Array<() => void> = [];

    void (async () => {
      const nextImgs: Record<string, CoverSlotRenderImage> = {};
      const nextMissing: Record<string, boolean> = {};
      for (const mid of trackedMediaIds) {
        const bin = await getEpisodeMediaBinary(mid);
        if (cancelled) {
          for (const d of disposers) d();
          return;
        }
        if (bin && bin.buffer && bin.buffer.byteLength > 0) {
          try {
            const decoded = await decodeImageFromArrayBuffer(
              bin.buffer,
              bin.mimeType || 'image/png'
            );
            if (cancelled) {
              decoded.dispose();
              for (const d of disposers) d();
              return;
            }
            disposers.push(decoded.dispose);
            nextImgs[mid] = {
              source: decoded.image,
              width: decoded.width,
              height: decoded.height,
            };
          } catch {
            nextMissing[mid] = true;
          }
        } else {
          nextMissing[mid] = true;
        }
      }
      if (!cancelled) {
        setUploadedImages(nextImgs);
        setMissingMediaIds(nextMissing);
      }
    })();

    return () => {
      cancelled = true;
      for (const d of disposers) {
        try {
          d();
        } catch {
          // ignore
        }
      }
    };
  }, [activeEpisode?.episodeId, trackedMediaIds]);

  const maxEpisodeDuration = Math.max(0, activeEpisode?.durationSec ?? 0);

  const episodeShots = useMemo(
    () =>
      (activeEpisode?.scenes ?? []).flatMap((sc) =>
        sc.shots.map((sh) => ({
          id: sh.id,
          label: `${sc.order}.${sh.order ?? 1} ${sh.title}`,
          startSec: sh.startSec ?? 0,
          durationSec: sh.durationSec ?? 0,
        }))
      ),
    [activeEpisode?.scenes]
  );

  const validation = useMemo(
    () => validateCoverSourceConfiguration(activeEpisode, draft, missingMediaIds),
    [activeEpisode, draft, missingMediaIds]
  );

  // Build list of active episode_frame timecodes needing 3D capture for preview
  const activeFrameRequests = useMemo(() => {
    if (!activeEpisode || maxEpisodeDuration <= 0 || episodeShots.length === 0) {
      return [] as Array<{ slotKey: string; cacheKey: string; timecodeSec: number }>;
    }
    const items: Array<{ slotKey: string; cacheKey: string; timecodeSec: number }> = [];
    const pushIfValid = (slotKey: string, slot: CoverSlotConfig) => {
      if (slot.sourceType !== 'episode_frame') return;
      if (!Number.isFinite(slot.timecodeSec) || slot.timecodeSec < 0) return;
      if (slot.timecodeSec > maxEpisodeDuration + 0.001) return;
      const clampedTc = Math.min(maxEpisodeDuration, Math.max(0, slot.timecodeSec));
      items.push({
        slotKey,
        cacheKey: `${episodeSignature}:${clampedTc.toFixed(3)}`,
        timecodeSec: clampedTc,
      });
    };

    if (draft.templateMode === 'collage_3') {
      pushIfValid('0', draft.collageSlots[0]);
      pushIfValid('1', draft.collageSlots[1]);
      pushIfValid('2', draft.collageSlots[2]);
    } else {
      pushIfValid('single', draft.singleSlot);
    }
    return items;
  }, [
    activeEpisode,
    episodeSignature,
    maxEpisodeDuration,
    episodeShots.length,
    draft.templateMode,
    draft.singleSlot,
    draft.collageSlots,
  ]);

  // Debounced actual 3D frame capture for live preview (never stores duplicate frames in IndexedDB)
  useEffect(() => {
    if (!activeEpisode || activeFrameRequests.length === 0) {
      previewAbortRef.current?.abort();
      setPreviewCapturing(false);
      setPreviewCaptureMsg(null);
      return;
    }

    const cache = frameCacheRef.current;
    const uncached = activeFrameRequests.filter((req) => !cache.has(req.cacheKey));
    if (uncached.length === 0) {
      setPreviewCapturing(false);
      setPreviewCaptureError(null);
      setPreviewCaptureMsg('Frame 3D siap');
      return;
    }

    const seq = ++previewSeqRef.current;
    const timer = window.setTimeout(() => {
      if (previewSeqRef.current !== seq) return;
      // Avoid competing with an active PNG export WebGL session
      if (exportLockRef.current) return;

      previewAbortRef.current?.abort();
      const controller = new AbortController();
      previewAbortRef.current = controller;

      setPreviewCapturing(true);
      setPreviewCaptureError(null);
      setPreviewCapturePct(12);
      setPreviewCaptureMsg('Menyiapkan frame 3D...');

      void (async () => {
        try {
          const uniqueRequests = Array.from(
            new Map(
              uncached.map((u) => [u.cacheKey, { key: u.cacheKey, timecodeSec: u.timecodeSec }])
            ).values()
          );
          const res = await captureEpisodeCover3DFrames({
            episode: activeEpisode,
            resolvers,
            requests: uniqueRequests,
            signal: controller.signal,
            onProgress: (pct, detail) => {
              if (previewSeqRef.current === seq) {
                setPreviewCapturePct(pct);
                setPreviewCaptureMsg(detail);
              }
            },
          });

          if (controller.signal.aborted || previewSeqRef.current !== seq) {
            for (const f of res.frames.values()) URL.revokeObjectURL(f.objectUrl);
            return;
          }

          for (const [ck, cap] of res.frames.entries()) {
            const img = await new Promise<HTMLImageElement>((resolve, reject) => {
              const el = new Image();
              el.onload = () => resolve(el);
              el.onerror = () => reject(new Error('Gagal mendecode buffer frame 3D.'));
              el.src = cap.objectUrl;
            });

            if (controller.signal.aborted) {
              URL.revokeObjectURL(cap.objectUrl);
              return;
            }

            const prev = cache.get(ck);
            if (prev) {
              URL.revokeObjectURL(prev.objectUrl);
              cache.delete(ck);
            }
            cache.set(ck, {
              key: ck,
              image: img,
              objectUrl: cap.objectUrl,
              width: cap.width,
              height: cap.height,
            });
            while (cache.size > MAX_PREVIEW_FRAME_CACHE) {
              const oldestKey = cache.keys().next().value;
              if (!oldestKey) break;
              const evicted = cache.get(oldestKey);
              if (evicted) URL.revokeObjectURL(evicted.objectUrl);
              cache.delete(oldestKey);
            }
          }

          setPreviewCaptureError(null);
          setPreviewCaptureMsg(
            res.warnings.length > 0
              ? `Frame 3D siap (${res.warnings[0]})`
              : 'Frame 3D aktif'
          );
          setPreviewFrameTick((n) => n + 1);
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          if (previewSeqRef.current === seq) {
            setPreviewCaptureError(
              err instanceof Error ? err.message : 'Gagal merender preview frame 3D.'
            );
            setPreviewCaptureMsg(null);
          }
        } finally {
          if (previewSeqRef.current === seq) {
            setPreviewCapturing(false);
          }
        }
      })();
    }, 240);

    return () => {
      window.clearTimeout(timer);
    };
  }, [activeEpisode, activeFrameRequests, resolvers, forceCaptureNonce]);

  const resolveSlotRenderImage = useCallback(
    (slot: CoverSlotConfig): CoverSlotRenderImage | null => {
      if (slot.sourceType === 'upload_image') {
        if (!slot.mediaId || slot.missingMedia || missingMediaIds[slot.mediaId]) return null;
        return uploadedImages[slot.mediaId] ?? null;
      }
      if (slot.sourceType === 'episode_frame') {
        if (!activeEpisode || maxEpisodeDuration <= 0 || episodeShots.length === 0) return null;
        if (!Number.isFinite(slot.timecodeSec) || slot.timecodeSec < 0 || slot.timecodeSec > maxEpisodeDuration + 0.001) {
          return null;
        }
        const clampedTc = Math.min(maxEpisodeDuration, Math.max(0, slot.timecodeSec));
        const ck = `${episodeSignature}:${clampedTc.toFixed(3)}`;
        const hit = frameCacheRef.current.get(ck);
        if (!hit) return null;
        return {
          source: hit.image,
          width: hit.width,
          height: hit.height,
        };
      }
      return null;
    },
    [
      activeEpisode,
      episodeShots.length,
      episodeSignature,
      maxEpisodeDuration,
      missingMediaIds,
      uploadedImages,
    ]
  );

  // Redraw 1080 × 1920 preview canvas whenever anything changes
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    try {
      compositeCoverToCanvas(
        canvas,
        activeEpisode,
        draft,
        {
          single: resolveSlotRenderImage(draft.singleSlot),
          collage: [
            resolveSlotRenderImage(draft.collageSlots[0]),
            resolveSlotRenderImage(draft.collageSlots[1]),
            resolveSlotRenderImage(draft.collageSlots[2]),
          ],
        },
        { isLivePreviewPlaceholder: true }
      );
    } catch {
      // ignore transient canvas errors
    }
  }, [activeEpisode, draft, resolveSlotRenderImage, fontsReadyTick, previewFrameTick]);

  const displayTitle = stripLegacy2dReferences(draft.title.trim()) || 'Judul Cerita';

  const handleForceRefresh3DPreview = () => {
    if (!activeEpisode) return;
    const cache = frameCacheRef.current;
    for (const req of activeFrameRequests) {
      const hit = cache.get(req.cacheKey);
      if (hit) {
        URL.revokeObjectURL(hit.objectUrl);
        cache.delete(req.cacheKey);
      }
    }
    setPreviewCaptureError(null);
    setForceCaptureNonce((n) => n + 1);
  };

  const handleUploadSlotImage = async (
    slotTarget: 'single' | 0 | 1 | 2,
    file: File
  ) => {
    setStatusError(null);
    setStatusNotice(null);
    if (!activeEpisode) {
      setStatusError(
        'Pilih atau buat episode aktif terlebih dahulu sebelum mengunggah gambar sampul.'
      );
      return;
    }
    const lower = file.name.toLowerCase();
    if (
      file.type &&
      !VALID_IMAGE_TYPES.has(file.type) &&
      !/\.(png|jpe?g|webp)$/i.test(lower)
    ) {
      setStatusError('Format gambar tidak didukung. Gunakan PNG, JPG, atau WEBP.');
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const magicErr = await validateImageMagic(bytes, file.name);
      if (magicErr) {
        setStatusError(magicErr);
        return;
      }
      const mimeType =
        file.type && VALID_IMAGE_TYPES.has(file.type)
          ? file.type
          : lower.endsWith('.png')
          ? 'image/png'
          : lower.endsWith('.webp')
          ? 'image/webp'
          : 'image/jpeg';

      // Verify browser can decode image before persisting
      const decodedCheck = await decodeImageFromArrayBuffer(buffer.slice(0), mimeType);
      decodedCheck.dispose();

      const sha256 = await computeArrayBufferSha256(buffer.slice(0));
      const mediaId = generateUniqueEntityId('cover');
      await saveEpisodeMediaBinary({
        mediaId,
        episodeId: activeEpisode.episodeId,
        role: 'cover_image',
        fileName: file.name,
        mimeType,
        buffer: buffer.slice(0),
        byteLength: buffer.byteLength,
        sha256,
        createdAt: Date.now(),
      });

      const updatedSlot: CoverSlotConfig = {
        sourceType: 'upload_image',
        timecodeSec: 0,
        mediaId,
        fileName: file.name,
        missingMedia: false,
        cropXPercent: 50,
        cropYPercent: 50,
        zoom: 1,
      };

      if (slotTarget === 'single') {
        onChangeDraft({ ...draft, singleSlot: updatedSlot });
      } else {
        const nextCollage: [CoverSlotConfig, CoverSlotConfig, CoverSlotConfig] = [
          draft.collageSlots[0],
          draft.collageSlots[1],
          draft.collageSlots[2],
        ];
        nextCollage[slotTarget] = updatedSlot;
        onChangeDraft({ ...draft, collageSlots: nextCollage });
      }

      setStatusNotice(`Gambar sampul "${file.name}" disimpan ke episode aktif.`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Gagal menyimpan gambar sampul.');
    }
  };

  const updateSlotConfig = (
    slotTarget: 'single' | 0 | 1 | 2,
    patch: Partial<CoverSlotConfig>
  ) => {
    if (slotTarget === 'single') {
      onChangeDraft({ ...draft, singleSlot: { ...draft.singleSlot, ...patch } });
    } else {
      const nextCollage: [CoverSlotConfig, CoverSlotConfig, CoverSlotConfig] = [
        draft.collageSlots[0],
        draft.collageSlots[1],
        draft.collageSlots[2],
      ];
      nextCollage[slotTarget] = { ...nextCollage[slotTarget], ...patch };
      onChangeDraft({ ...draft, collageSlots: nextCollage });
    }
  };

  const triggerPngDownload = (url: string, fileName: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleExportCoverPng = async () => {
    if (!activeEpisode || !validation.valid || exportLockRef.current) return;

    exportLockRef.current = true;
    previewAbortRef.current?.abort();
    setPreviewCapturing(false);

    if (exportResultRef.current?.downloadUrl) {
      URL.revokeObjectURL(exportResultRef.current.downloadUrl);
      exportResultRef.current = null;
    }

    const controller = new AbortController();
    exportAbortRef.current = controller;

    setExportResult(null);
    setExportError(null);
    setStatusError(null);
    setExportBusy(true);
    setExportProgress({
      stage: 'validating',
      progressPercent: 5,
      message: 'Menyiapkan ekspor sampul PNG 1080 × 1920...',
    });

    try {
      const result = await exportCoverPng1080x1920({
        episode: activeEpisode,
        cover: draft,
        resolvers,
        signal: controller.signal,
        onProgress: (snap) => setExportProgress(snap),
      });

      if (controller.signal.aborted) {
        URL.revokeObjectURL(result.downloadUrl);
        return;
      }

      exportResultRef.current = result;
      setExportResult(result);
      setStatusNotice(
        `Sampul PNG ${result.width} × ${result.height} (${formatCoverBytes(result.byteLength)}) terverifikasi dan siap diunduh.`
      );
      triggerPngDownload(result.downloadUrl, result.fileName);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusNotice('Ekspor sampul PNG dibatalkan.');
      } else {
        setExportError(
          err instanceof Error ? err.message : 'Gagal mengekspor sampul PNG 1080 × 1920.'
        );
      }
    } finally {
      exportLockRef.current = false;
      setExportBusy(false);
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const handleSharePng = async () => {
    if (!exportResult || shareBusy) return;
    setShareBusy(true);
    try {
      const file = new File([exportResult.blob], exportResult.fileName, {
        type: 'image/png',
      });
      await navigator.share({
        title: displayTitle,
        files: [file],
      });
      setStatusNotice('Dialog Bagikan / Simpan sistem dibuka.');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        // User cancelled share sheet
      } else {
        setStatusError('Perangkat tidak dapat membagikan file PNG secara langsung; gunakan tombol Unduh PNG.');
      }
    } finally {
      setShareBusy(false);
    }
  };

  const activeCaption = socialCaptions[platformTab];
  const clipboardPreviewText = formatSocialCaptionForClipboard(activeCaption);

  const handleCopyCaption = async () => {
    if (!clipboardPreviewText) {
      setStatusError('Caption masih kosong.');
      return;
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(clipboardPreviewText);
      } else {
        const ta = document.createElement('textarea');
        ta.value = clipboardPreviewText;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setCopiedPlatform(platformTab);
      setStatusError(null);
      setStatusNotice(`Caption ${platformTab.toUpperCase()} disalin ke clipboard.`);
      window.setTimeout(() => setCopiedPlatform(null), 2000);
    } catch {
      setStatusError('Clipboard diblokir browser; salin teks secara manual dari kolom preview.');
    }
  };

  const renderSlotEditorRow = (
    label: string,
    slotTarget: 'single' | 0 | 1 | 2,
    slot: CoverSlotConfig
  ) => {
    const hasMissing = Boolean(
      slot.mediaId && (slot.missingMedia || missingMediaIds[slot.mediaId])
    );
    const isOutOfRange =
      slot.sourceType === 'episode_frame' &&
      maxEpisodeDuration > 0 &&
      slot.timecodeSec > maxEpisodeDuration + 0.001;
    const noEpisodeShots =
      slot.sourceType === 'episode_frame' &&
      (episodeShots.length === 0 || maxEpisodeDuration <= 0);
    const cropX = slot.cropXPercent ?? 50;
    const cropY = slot.cropYPercent ?? 50;
    const zoom = slot.zoom ?? 1;
    const cropModified = cropX !== 50 || cropY !== 50 || Math.abs(zoom - 1) > 0.01;

    return (
      <div
        key={String(slotTarget)}
        className="rounded-lg border border-[#26262E] bg-[#0E0E13] p-2.5 space-y-2.5 text-xs"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-semibold text-[#F8F7F4]">{label}</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                updateSlotConfig(slotTarget, { sourceType: 'episode_frame', missingMedia: false })
              }
              className={`min-h-[30px] px-2 rounded border text-[11px] font-medium cursor-pointer ${
                slot.sourceType === 'episode_frame'
                  ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                  : 'bg-[#131318] text-[#F4F3EF] border-[#26262E]'
              }`}
            >
              Frame Timecode
            </button>
            <label className="min-h-[30px] px-2 rounded border border-[#26262E] bg-[#131318] hover:border-[#E5B454] text-[11px] font-medium text-[#E5B454] inline-flex items-center gap-1 cursor-pointer">
              <ImagePlus className="w-3 h-3" />
              <span>Upload Gambar</span>
              <input
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleUploadSlotImage(slotTarget, f);
                  e.target.value = '';
                }}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        {slot.sourceType === 'episode_frame' && (
          <div className="space-y-2">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-[11px] text-[#8C8B86]">
                  Slider Timecode 3D
                </label>
                <span className="font-mono text-[11px] text-[#E5B454] tabular-nums">
                  {formatTimecodeMs(slot.timecodeSec)} / {formatTimecodeMs(maxEpisodeDuration)}
                </span>
              </div>
              <input
                type="range"
                aria-label={`Slider waktu ${label}`}
                min={0}
                max={Math.max(0.1, maxEpisodeDuration)}
                step={0.1}
                disabled={maxEpisodeDuration <= 0}
                value={Math.min(Math.max(0, slot.timecodeSec), Math.max(0.1, maxEpisodeDuration))}
                onChange={(e) =>
                  updateSlotConfig(slotTarget, {
                    timecodeSec: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full accent-[#E5B454] cursor-pointer disabled:opacity-50"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-[#8C8B86] mb-0.5">
                  Timecode Frame (detik · maks {maxEpisodeDuration.toFixed(1)}s)
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={slot.timecodeSec}
                  onChange={(e) =>
                    updateSlotConfig(slotTarget, {
                      timecodeSec: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#8C8B86] mb-0.5">Pilih Shot Episode</label>
                <select
                  value=""
                  onChange={(e) => {
                    const sec = Number(e.target.value);
                    if (Number.isFinite(sec)) {
                      updateSlotConfig(slotTarget, { sourceType: 'episode_frame', timecodeSec: sec });
                    }
                  }}
                  className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
                >
                  <option value="">{episodeShots.length > 0 ? 'Pilih timecode shot...' : 'Belum ada shot'}</option>
                  {episodeShots.map((s) => (
                    <option key={s.id} value={s.startSec}>
                      {formatTimecodeMs(s.startSec)} — {s.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {isOutOfRange && (
              <div className="rounded border border-[#F87171]/45 bg-red-500/10 px-2.5 py-2 flex items-center justify-between gap-2 flex-wrap text-[11px] text-[#F87171]">
                <span>
                  Timecode {slot.timecodeSec.toFixed(1)}s melewati durasi episode ({maxEpisodeDuration.toFixed(1)}s).
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateSlotConfig(slotTarget, {
                      timecodeSec: Number(Math.max(0, maxEpisodeDuration - 0.1).toFixed(1)),
                    })
                  }
                  className="px-2 py-1 rounded bg-[#E5B454] text-[#0B0B0D] font-semibold cursor-pointer"
                >
                  Sesuaikan ke {Math.max(0, maxEpisodeDuration - 0.1).toFixed(1)}s
                </button>
              </div>
            )}

            {noEpisodeShots && (
              <div className="rounded border border-[#E5B454]/40 bg-[#E5B454]/10 px-2.5 py-1.5 text-[11px] text-[#F6C453]">
                Episode belum memiliki shot 3D aktif. Impor storyboard/shot terlebih dahulu atau pilih Upload Gambar.
              </div>
            )}
          </div>
        )}

        {slot.sourceType === 'upload_image' && (
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className={hasMissing ? 'text-[#F87171]' : 'text-[#4ADE80]'}>
              {hasMissing
                ? `Gambar "${slot.fileName || slot.mediaId}" hilang — unggah ulang atau Restore ZIP.`
                : `Gambar aktif: ${slot.fileName || slot.mediaId}`}
            </span>
            <button
              type="button"
              onClick={() =>
                updateSlotConfig(slotTarget, {
                  sourceType: 'none',
                  mediaId: null,
                  fileName: null,
                  missingMedia: false,
                })
              }
              className="text-[#8C8B86] hover:text-[#F87171] cursor-pointer"
            >
              Lepas
            </button>
          </div>
        )}

        {slot.sourceType !== 'none' && (
          <div className="pt-1.5 border-t border-[#26262E]/70 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] text-[#8C8B86]">
                <Crop className="w-3 h-3 text-[#E5B454]" />
                Framing &amp; Crop
              </span>
              {cropModified && (
                <button
                  type="button"
                  onClick={() =>
                    updateSlotConfig(slotTarget, {
                      cropXPercent: 50,
                      cropYPercent: 50,
                      zoom: 1,
                    })
                  }
                  className="text-[11px] text-[#E5B454] hover:underline cursor-pointer"
                >
                  Reset Crop
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 min-[375px]:grid-cols-3 gap-2">
              <label className="block">
                <span className="text-[10px] text-[#8C8B86]">Crop X ({Math.round(cropX)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={cropX}
                  onChange={(e) =>
                    updateSlotConfig(slotTarget, { cropXPercent: Number(e.target.value) })
                  }
                  className="w-full accent-[#E5B454]"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-[#8C8B86]">Crop Y ({Math.round(cropY)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={cropY}
                  onChange={(e) =>
                    updateSlotConfig(slotTarget, { cropYPercent: Number(e.target.value) })
                  }
                  className="w-full accent-[#E5B454]"
                />
              </label>
              <label className="block">
                <span className="text-[10px] text-[#8C8B86]">Zoom ({zoom.toFixed(2)}×)</span>
                <input
                  type="range"
                  min={1}
                  max={2.5}
                  step={0.05}
                  value={zoom}
                  onChange={(e) =>
                    updateSlotConfig(slotTarget, { zoom: Number(e.target.value) })
                  }
                  className="w-full accent-[#E5B454]"
                />
              </label>
            </div>
          </div>
        )}
      </div>
    );
  };

  const shareSupported = exportResult ? canShareFilesInBrowser(exportResult.fileName) : false;

  return (
    <section
      aria-label="Sampul Episode"
      className="flex-1 min-h-0 bg-[#0E0E13] overflow-y-auto overflow-x-hidden px-3 sm:px-6 py-4 sm:py-6"
    >
      <div className="w-full max-w-xl mx-auto space-y-4 pb-8">
        <div className="flex items-baseline justify-between gap-3 flex-wrap">
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#F8F7F4]">
            Sampul &amp; Caption Episode
          </h1>
          <span className="font-mono text-[11px] text-[#E5B454]">
            P3.3 · Sampul 9:16 &amp; Ekspor PNG 1080 × 1920
          </span>
        </div>

        {statusError && (
          <div
            role="alert"
            className="rounded-xl border border-[#F87171]/45 bg-red-500/15 px-3.5 py-2.5 text-xs text-[#F87171] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{statusError}</span>
          </div>
        )}
        {statusNotice && (
          <div
            role="status"
            className="rounded-xl border border-[#4ADE80]/40 bg-emerald-500/15 px-3.5 py-2.5 text-xs text-[#4ADE80] flex items-start gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{statusNotice}</span>
          </div>
        )}

        {/* 9:16 (1080 x 1920) Live Cover Preview Canvas — 100% consistent with PNG Export */}
        <div className="w-full flex flex-col items-center gap-2">
          <div className="w-full max-w-[410px] aspect-[9/16] rounded-xl border border-[#26262E] bg-[#0B0B0D] overflow-hidden shadow-xl">
            <canvas
              ref={previewCanvasRef}
              width={COVER_EXPORT_WIDTH}
              height={COVER_EXPORT_HEIGHT}
              role="img"
              aria-label={`Preview Sampul 9:16 ${displayTitle}`}
              className="w-full h-full block"
            />
          </div>

          <div className="w-full max-w-[410px] flex items-center justify-between gap-2 text-[11px] text-[#8C8B86] flex-wrap">
            <span className="font-mono">
              Preview 1080 × 1920 (9:16 · sRGB)
            </span>
            <div className="flex items-center gap-2">
              {previewCapturing ? (
                <span className="inline-flex items-center gap-1 text-[#E5B454]">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>{previewCaptureMsg || `Merender ${previewCapturePct}%`}</span>
                </span>
              ) : previewCaptureError ? (
                <span className="text-[#F87171]">{previewCaptureError}</span>
              ) : previewCaptureMsg ? (
                <span className="text-[#4ADE80]">{previewCaptureMsg}</span>
              ) : null}

              {activeFrameRequests.length > 0 && !previewCapturing && !exportBusy && (
                <button
                  type="button"
                  onClick={handleForceRefresh3DPreview}
                  title="Capture ulang frame 3D dari stage produksi"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#26262E] bg-[#131318] hover:border-[#E5B454] text-[#F4F3EF] cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3 text-[#E5B454]" />
                  <span>Refresh 3D</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Cover Editor Controls */}
        <div className="space-y-3">
          <div className="rounded-xl border border-[#26262E] bg-[#131318] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F8F7F4]">Identitas Sampul Episode</span>
              <button
                type="button"
                onClick={() => {
                  onChangeDraft({ ...INITIAL_COVER_DRAFT });
                  setStatusNotice('Sampul direset ke preset default episode aktif.');
                }}
                className="min-h-[34px] px-2.5 rounded-lg border border-[#26262E] bg-[#0E0E13] hover:border-[#E5B454] text-[11px] font-medium text-[#F4F3EF] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 text-[#E5B454]" />
                Reset Sampul
              </button>
            </div>

            <div className="space-y-2">
              <div>
                <label htmlFor="sampul-title-input" className="block text-xs font-semibold text-[#F8F7F4] mb-1">
                  Judul Sampul (Putih Serif)
                </label>
                <input
                  id="sampul-title-input"
                  type="text"
                  value={draft.title}
                  onChange={(e) => onChangeDraft({ ...draft, title: e.target.value })}
                  placeholder="Judul Cerita"
                  maxLength={80}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] text-sm text-[#F4F3EF] placeholder:text-[#8C8B86] focus:outline-none focus:border-[#E5B454]"
                />
              </div>

              <div>
                <label htmlFor="sampul-subtitle-input" className="block text-xs font-semibold text-[#F8F7F4] mb-1">
                  Subjudul Emas <span className="font-mono text-[11px] text-[#F6C453]">(#F6C453)</span>
                </label>
                <input
                  id="sampul-subtitle-input"
                  type="text"
                  value={draft.goldSubtitle}
                  onChange={(e) => onChangeDraft({ ...draft, goldSubtitle: e.target.value })}
                  placeholder="Subjudul Episode"
                  maxLength={80}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] text-sm text-[#F6C453] placeholder:text-[#8C8B86] focus:outline-none focus:border-[#E5B454]"
                />
              </div>

              <div>
                <label htmlFor="sampul-tagline-input" className="block text-xs text-[#8C8B86] mb-1">
                  Tagline Opsional
                </label>
                <input
                  id="sampul-tagline-input"
                  type="text"
                  value={draft.tagline}
                  onChange={(e) => onChangeDraft({ ...draft, tagline: e.target.value })}
                  placeholder="mis. Episode 01 · Dunia Aneh"
                  maxLength={80}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] text-xs text-[#F4F3EF] placeholder:text-[#8C8B86] focus:outline-none focus:border-[#E5B454]"
                />
              </div>
            </div>
          </div>

          {/* Template Mode + Frame/Image Slots */}
          <div className="rounded-xl border border-[#26262E] bg-[#131318] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F8F7F4]">Template &amp; Sumber Gambar / Frame</span>
              <span className="font-mono text-[11px] text-[#E5B454]">1080 × 1920</span>
            </div>

            <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-2">
              {(['single', 'collage_3'] as CoverTemplateMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={draft.templateMode === mode}
                  onClick={() => onChangeDraft({ ...draft, templateMode: mode })}
                  className={`min-h-[44px] px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                    draft.templateMode === mode
                      ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                      : 'bg-[#0E0E13] text-[#F4F3EF] border-[#26262E] hover:border-[#E5B454]'
                  }`}
                >
                  {mode === 'single' ? 'Single Frame / Gambar' : 'Kolase 3 Adegan'}
                </button>
              ))}
            </div>

            {draft.templateMode === 'single' ? (
              renderSlotEditorRow('Slot Utama (Single)', 'single', draft.singleSlot)
            ) : (
              <div className="space-y-2">
                {renderSlotEditorRow('Kolase · Adegan 1', 0, draft.collageSlots[0])}
                {renderSlotEditorRow('Kolase · Adegan 2', 1, draft.collageSlots[1])}
                {renderSlotEditorRow('Kolase · Adegan 3', 2, draft.collageSlots[2])}
              </div>
            )}
          </div>

          {/* Typography, Position, Colors, Watermark Controls */}
          <div className="rounded-xl border border-[#26262E] bg-[#131318] p-3.5 space-y-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-[#F8F7F4]">
              <Type className="w-4 h-4 text-[#E5B454]" />
              <span>Pengaturan Teks &amp; Watermark Sampul</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-[#8C8B86] mb-1">Font Judul</label>
                <select
                  value={draft.titleFont}
                  onChange={(e) =>
                    onChangeDraft({
                      ...draft,
                      titleFont:
                        e.target.value === 'Plus Jakarta Sans' ? 'Plus Jakarta Sans' : 'Fraunces',
                    })
                  }
                  className="w-full min-h-[38px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                >
                  <option value="Fraunces">Fraunces (Serif Semibold)</option>
                  <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#8C8B86] mb-1">Warna Judul</label>
                <input
                  type="color"
                  value={draft.titleColor}
                  onChange={(e) => onChangeDraft({ ...draft, titleColor: e.target.value.toUpperCase() })}
                  className="w-full h-[38px] rounded border border-[#26262E] bg-[#0E0E13] cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#8C8B86] mb-1">Warna Subjudul Emas</label>
                <input
                  type="color"
                  value={draft.subtitleColor}
                  onChange={(e) =>
                    onChangeDraft({ ...draft, subtitleColor: e.target.value.toUpperCase() })
                  }
                  className="w-full h-[38px] rounded border border-[#26262E] bg-[#0E0E13] cursor-pointer"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="block">
                <span className="text-[11px] text-[#8C8B86]">Ukuran Judul ({draft.titleSizePercent}%)</span>
                <input
                  type="range"
                  min={50}
                  max={180}
                  value={draft.titleSizePercent}
                  onChange={(e) =>
                    onChangeDraft({ ...draft, titleSizePercent: Number(e.target.value) })
                  }
                  className="w-full accent-[#E5B454]"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-[#8C8B86]">Subjudul ({draft.subtitleSizePercent}%)</span>
                <input
                  type="range"
                  min={50}
                  max={180}
                  value={draft.subtitleSizePercent}
                  onChange={(e) =>
                    onChangeDraft({ ...draft, subtitleSizePercent: Number(e.target.value) })
                  }
                  className="w-full accent-[#E5B454]"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-[#8C8B86]">Posisi X ({draft.textPosXPercent}%)</span>
                <input
                  type="range"
                  min={15}
                  max={85}
                  value={draft.textPosXPercent}
                  onChange={(e) =>
                    onChangeDraft({ ...draft, textPosXPercent: Number(e.target.value) })
                  }
                  className="w-full accent-[#E5B454]"
                />
              </label>
              <label className="block">
                <span className="text-[11px] text-[#8C8B86]">Posisi Y ({draft.textPosYPercent}%)</span>
                <input
                  type="range"
                  min={20}
                  max={80}
                  value={draft.textPosYPercent}
                  onChange={(e) =>
                    onChangeDraft({ ...draft, textPosYPercent: Number(e.target.value) })
                  }
                  className="w-full accent-[#E5B454]"
                />
              </label>
            </div>

            <div className="pt-1 flex items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-[#F8F7F4]">Watermark @kiboverse</div>
                <div className="text-[11px] text-[#8C8B86]">Identitas putih pojok kanan atas sampul</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.showWatermark}
                onClick={() => onChangeDraft({ ...draft, showWatermark: !draft.showWatermark })}
                className={`min-h-[40px] px-3.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                  draft.showWatermark
                    ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                    : 'bg-[#0E0E13] text-[#8C8B86] border-[#26262E]'
                }`}
              >
                {draft.showWatermark ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>

            <div className="pt-1 flex items-center justify-between gap-3 border-t border-[#26262E]/70">
              <div>
                <div className="font-semibold text-[#F8F7F4]">Overlay Subtitle Video (Opsional)</div>
                <div className="text-[11px] text-[#8C8B86]">Default mati agar judul sampul tetap bersih</div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(draft.includeVideoSubtitle)}
                onClick={() =>
                  onChangeDraft({ ...draft, includeVideoSubtitle: !draft.includeVideoSubtitle })
                }
                className={`min-h-[40px] px-3.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                  draft.includeVideoSubtitle
                    ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                    : 'bg-[#0E0E13] text-[#8C8B86] border-[#26262E]'
                }`}
              >
                {draft.includeVideoSubtitle ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>
          </div>

          {/* P3.3 Actual 1080 × 1920 PNG Export Panel */}
          <div className="rounded-xl border border-[#E5B454]/45 bg-[#131318] p-3.5 space-y-3">
            {validation.issues.length > 0 && (
              <div className="space-y-1.5">
                {validation.issues.map((issue) => (
                  <div
                    key={issue.id}
                    className={`rounded-lg border px-2.5 py-2 text-[11px] flex items-start gap-2 ${
                      issue.severity === 'blocker'
                        ? 'border-[#F87171]/45 bg-red-500/10 text-[#F87171]'
                        : 'border-[#E5B454]/40 bg-[#E5B454]/10 text-[#F6C453]'
                    }`}
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{issue.message}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!validation.valid || exportBusy}
                onClick={() => void handleExportCoverPng()}
                className="flex-1 min-h-[48px] px-4 py-2.5 rounded-xl bg-[#E5B454] hover:bg-[#F2BA59] text-[#0B0B0D] font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {exportBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <Download className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {exportBusy
                    ? 'Memproses Sampul PNG (1080 × 1920)...'
                    : 'Unduh Sampul PNG (1080 × 1920)'}
                </span>
              </button>

              {exportBusy && (
                <button
                  type="button"
                  onClick={handleCancelExport}
                  className="min-h-[48px] px-3.5 rounded-xl border border-[#F87171]/50 bg-[#0E0E13] text-[#F87171] hover:bg-red-500/15 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Batal</span>
                </button>
              )}
            </div>

            {exportBusy && exportProgress && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-[#F4F3EF]">
                  <span>{exportProgress.message}</span>
                  <span className="font-mono text-[#E5B454]">{exportProgress.progressPercent}%</span>
                </div>
                <div className="h-2 rounded-full bg-[#0E0E13] border border-[#26262E] overflow-hidden">
                  <div
                    className="h-full bg-[#E5B454] transition-all duration-150"
                    style={{ width: `${Math.max(4, Math.min(100, exportProgress.progressPercent))}%` }}
                  />
                </div>
              </div>
            )}

            {exportError && (
              <div
                role="alert"
                className="rounded-lg border border-[#F87171]/45 bg-red-500/15 p-3 space-y-2 text-xs text-[#F87171]"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{exportError}</span>
                </div>
                <button
                  type="button"
                  disabled={!validation.valid || exportBusy}
                  onClick={() => void handleExportCoverPng()}
                  className="min-h-[34px] px-3 rounded-lg bg-[#E5B454] text-[#0B0B0D] font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Coba Lagi</span>
                </button>
              </div>
            )}

            {exportResult && !exportBusy && (
              <div className="rounded-xl border border-[#4ADE80]/40 bg-[#0E0E13] p-3 space-y-3 text-xs">
                <div className="flex items-start gap-3">
                  <img
                    src={exportResult.downloadUrl}
                    alt={`Hasil PNG ${exportResult.fileName}`}
                    className="w-16 aspect-[9/16] rounded-lg border border-[#26262E] object-cover shrink-0 bg-[#0B0B0D]"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 text-[#4ADE80] font-semibold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>PNG Final Terverifikasi</span>
                    </div>
                    <div className="font-mono text-[11px] text-[#F8F7F4] truncate">
                      {exportResult.fileName}
                    </div>
                    <div className="font-mono text-[11px] text-[#8C8B86]">
                      {exportResult.width} × {exportResult.height} px · PNG sRGB ·{' '}
                      {formatCoverBytes(exportResult.byteLength)}
                    </div>
                    {exportResult.captured3dFrameCount > 0 && (
                      <div className="text-[11px] text-[#E5B454]">
                        {exportResult.captured3dFrameCount} frame 3D aktual dirender
                      </div>
                    )}
                  </div>
                </div>

                {exportResult.warnings.length > 0 && (
                  <div className="rounded-lg border border-[#E5B454]/35 bg-[#E5B454]/10 px-2.5 py-2 text-[11px] text-[#F6C453] space-y-1">
                    {exportResult.warnings.map((w, idx) => (
                      <div key={idx}>{w}</div>
                    ))}
                  </div>
                )}

                <div className="flex flex-col min-[375px]:flex-row gap-2">
                  <a
                    href={exportResult.downloadUrl}
                    download={exportResult.fileName}
                    className="flex-1 min-h-[42px] px-3 rounded-lg bg-[#E5B454] hover:bg-[#F2BA59] text-[#0B0B0D] font-semibold text-xs inline-flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-4 h-4" />
                    <span>Unduh PNG</span>
                  </a>
                  {shareSupported && (
                    <button
                      type="button"
                      disabled={shareBusy}
                      onClick={() => void handleSharePng()}
                      className="flex-1 min-h-[42px] px-3 rounded-lg border border-[#E5B454]/60 bg-[#131318] hover:bg-[#E5B454] text-[#E5B454] hover:text-[#0B0B0D] font-semibold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>{shareBusy ? 'Membagikan...' : 'Bagikan / Simpan'}</span>
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-[#8C8B86]">
                  Di Safari iPhone, gunakan Unduh (Files) atau Bagikan → Simpan Gambar untuk menyimpan ke Photos.
                </p>
              </div>
            )}
          </div>

          {/* Caption Media Sosial Panel (P1.6) */}
          <div className="rounded-xl border border-[#26262E] bg-[#131318] p-3.5 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Share2 className="w-4 h-4 text-[#E5B454]" />
                <span className="font-semibold text-[#F8F7F4]">Caption Media Sosial</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const generated = generateSocialCaptionsForEpisode(activeEpisode);
                  onChangeSocialCaptions(generated);
                  setStatusNotice('Draft caption disusun dari data episode aktif.');
                }}
                className="min-h-[36px] px-3 rounded-lg bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Susun Draft Caption
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'facebook', label: 'Facebook Reels' },
                  { id: 'instagram', label: 'Instagram Reels' },
                  { id: 'tiktok', label: 'TikTok' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={platformTab === tab.id}
                  onClick={() => setPlatformTab(tab.id)}
                  className={`min-h-[38px] px-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                    platformTab === tab.id
                      ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                      : 'bg-[#0E0E13] text-[#F4F3EF] border-[#26262E]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="space-y-2">
              <div>
                <label className="block text-[11px] text-[#8C8B86] mb-1">Hook</label>
                <input
                  type="text"
                  value={activeCaption.hook}
                  onChange={(e) =>
                    onChangeSocialCaptions({
                      ...socialCaptions,
                      [platformTab]: { ...activeCaption, hook: e.target.value },
                    })
                  }
                  placeholder="Kalimat pembuka..."
                  className="w-full min-h-[38px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#8C8B86] mb-1">Isi Caption</label>
                <textarea
                  rows={2}
                  value={activeCaption.body}
                  onChange={(e) =>
                    onChangeSocialCaptions({
                      ...socialCaptions,
                      [platformTab]: { ...activeCaption, body: e.target.value },
                    })
                  }
                  placeholder="Ringkasan cerita..."
                  className="w-full px-2.5 py-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] resize-y"
                />
              </div>

              <div>
                <label className="block text-[11px] text-[#8C8B86] mb-1">Pertanyaan Opsional</label>
                <input
                  type="text"
                  value={activeCaption.question}
                  onChange={(e) =>
                    onChangeSocialCaptions({
                      ...socialCaptions,
                      [platformTab]: { ...activeCaption, question: e.target.value },
                    })
                  }
                  placeholder="Pertanyaan interaktif untuk komentar..."
                  className="w-full min-h-[38px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] text-[#8C8B86]">Hashtag (tanpa animasi 2D)</label>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeSocialCaptions({
                        ...socialCaptions,
                        [platformTab]: {
                          ...activeCaption,
                          includeHashtags: !activeCaption.includeHashtags,
                        },
                      })
                    }
                    className={`min-h-[28px] px-2 rounded border text-[11px] font-medium cursor-pointer ${
                      activeCaption.includeHashtags
                        ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                        : 'bg-[#0E0E13] text-[#8C8B86] border-[#26262E]'
                    }`}
                  >
                    {activeCaption.includeHashtags ? 'Hashtag Aktif' : 'Hashtag Mati'}
                  </button>
                </div>
                <input
                  type="text"
                  value={activeCaption.hashtags}
                  onChange={(e) =>
                    onChangeSocialCaptions({
                      ...socialCaptions,
                      [platformTab]: { ...activeCaption, hashtags: e.target.value },
                    })
                  }
                  placeholder="#kiboverse #duniaaneh #cerita3d"
                  className="w-full min-h-[38px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[11px] text-[#E5B454]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-[11px] text-[#8C8B86]">Preview / Edit Bebas</label>
                  {activeCaption.fullTextOverride !== null &&
                    activeCaption.fullTextOverride !== undefined && (
                      <button
                        type="button"
                        onClick={() =>
                          onChangeSocialCaptions({
                            ...socialCaptions,
                            [platformTab]: { ...activeCaption, fullTextOverride: null },
                          })
                        }
                        className="text-[11px] text-[#E5B454] hover:underline cursor-pointer"
                      >
                        Ikuti Field Terstruktur
                      </button>
                    )}
                </div>
                <textarea
                  rows={4}
                  value={clipboardPreviewText}
                  onChange={(e) =>
                    onChangeSocialCaptions({
                      ...socialCaptions,
                      [platformTab]: { ...activeCaption, fullTextOverride: e.target.value },
                    })
                  }
                  placeholder="Hasil gabungan caption siap salin..."
                  className="w-full px-2.5 py-2 rounded border border-[#26262E] bg-[#0E0E13] text-xs text-[#F4F3EF] resize-y"
                />
              </div>

              <button
                type="button"
                onClick={() => void handleCopyCaption()}
                className="w-full min-h-[42px] px-3 rounded-lg border border-[#E5B454]/60 bg-[#0E0E13] hover:bg-[#E5B454] text-[#E5B454] hover:text-[#0B0B0D] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {copiedPlatform === platformTab ? (
                  <ClipboardCheck className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>
                  {copiedPlatform === platformTab
                    ? 'Caption Disalin!'
                    : `Salin Caption ${platformTab.toUpperCase()}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
