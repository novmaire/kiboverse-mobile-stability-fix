import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Info,
  Lock,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import type { CharacterPreset } from './HairCustomizerPanel';
import { LumiViewport, type LumiViewportHandle } from '../studio/LumiViewport';
import {
  ACCESSORY_OPTIONS,
  type AccessoryConfig,
} from '../studio/accessoriesEngine';
import {
  BODY_PROFILE_OPTIONS,
  CHARACTER_TYPE_OPTIONS,
  CHARACTER_TYPE_SPECS,
  SKIN_COLOR_SWATCHES,
  sanitizeSkinColor,
} from '../studio/bodyProfile';
import {
  CLOTHING_LIBRARY,
  DEFAULT_OUTFIT_FITTING,
  isCustomClothingId,
  sanitizeOutfitFitting,
} from '../studio/clothingEngine';
import type { MotionTestMode } from '../studio/engine';
import type { StoredGlbAccessoryRecord } from '../studio/externalAccessoryStorage';
import type { StoredGlbHairRecord } from '../studio/externalHairStorage';
import {
  EXPRESSION_PRESETS,
  EYE_DESIGN_OPTIONS,
  IRIS_COLOR_SWATCHES,
  type ExpressionKey,
  type FaceStyleId,
} from '../studio/faceEngine';
import type { LoadedExternalAccessoryAsset } from '../studio/gltfAccessoryLoader';
import {
  type CustomClothingFitConfig,
  DEFAULT_CUSTOM_CLOTHING_FIT,
  type LoadedExternalClothingAsset,
  computeSmartAutoClothingFit,
} from '../studio/gltfClothingLoader';
import {
  DEFAULT_EXTERNAL_HAIR_CONFIG,
  type LoadedExternalHairAsset,
  createAutoFittedExternalConfig,
} from '../studio/gltfHairLoader';
import { HEAD_SHAPE_PRESETS } from '../studio/headEngine';
import type { ModularLibraryItem } from '../studio/modularLibraryModels';
import type {
  CastAssetReferences,
  CastCharacterSnapshotConfig,
  EpisodeCastMember,
} from '../types/productionLayout';

export type EpisodeCastModalMode = 'preview' | 'edit' | 'source_detail';

interface EpisodeCastModalProps {
  member: EpisodeCastMember | null;
  mode: EpisodeCastModalMode;
  onChangeMode: (nextMode: EpisodeCastModalMode) => void;
  onClose: () => void;
  availableHairs: StoredGlbHairRecord[];
  availableAccessories: StoredGlbAccessoryRecord[];
  modularClothingItems: ModularLibraryItem[];
  sourcePresets: CharacterPreset[];
  resolveHairAsset: (
    member: EpisodeCastMember,
    hairId: string | null | undefined
  ) => Promise<{ asset: LoadedExternalHairAsset | null; record: StoredGlbHairRecord | null; error?: string }>;
  resolveClothingAsset: (
    member: EpisodeCastMember,
    outfitId: string
  ) => Promise<LoadedExternalClothingAsset | null>;
  resolveAccessoryAsset: (
    member: EpisodeCastMember,
    accId: string | null | undefined
  ) => Promise<{ asset: LoadedExternalAccessoryAsset | null; record: StoredGlbAccessoryRecord | null }>;
  onSaveChanges: (payload: {
    castId: string;
    name: string;
    role: string;
    snapshotConfig: CastCharacterSnapshotConfig;
    assetRefs: CastAssetReferences;
    thumbnail: string;
  }) => void;
  onResetToBaseline: (castId: string) => EpisodeCastMember | null;
}

const MOTION_OPTIONS: Array<{ id: MotionTestMode; label: string }> = [
  { id: 'idle', label: 'Idle' },
  { id: 'turn_head', label: 'Toleh' },
  { id: 'walk', label: 'Jalan' },
  { id: 'run', label: 'Lari' },
  { id: 'jump', label: 'Loncat' },
];

const SKIN_SWATCH_BG_CLASS: Record<string, string> = {
  '#f4cab1': 'bg-[#f4cab1]',
  '#fae0cf': 'bg-[#fae0cf]',
  '#ecc0a3': 'bg-[#ecc0a3]',
  '#dda683': 'bg-[#dda683]',
  '#c68963': 'bg-[#c68963]',
  '#9e6747': 'bg-[#9e6747]',
  '#6f4631': 'bg-[#6f4631]',
  '#f1dbd2': 'bg-[#f1dbd2]',
};

const IRIS_SWATCH_BG_CLASS: Record<string, string> = {
  default: 'bg-[#281e22]',
  '#281e22': 'bg-[#281e22]',
  '#3e251e': 'bg-[#3e251e]',
  '#1f2d48': 'bg-[#1f2d48]',
  '#2a4d3c': 'bg-[#2a4d3c]',
  '#5a3e6b': 'bg-[#5a3e6b]',
  '#7a4b2b': 'bg-[#7a4b2b]',
  '#9b3648': 'bg-[#9b3648]',
  '#3b4754': 'bg-[#3b4754]',
};

function cloneSnapshot(snap: CastCharacterSnapshotConfig): CastCharacterSnapshotConfig {
  return JSON.parse(JSON.stringify(snap)) as CastCharacterSnapshotConfig;
}

export function EpisodeCastModal({
  member,
  mode,
  onChangeMode,
  onClose,
  availableHairs,
  availableAccessories,
  modularClothingItems,
  sourcePresets,
  resolveHairAsset,
  resolveClothingAsset,
  resolveAccessoryAsset,
  onSaveChanges,
  onResetToBaseline,
}: EpisodeCastModalProps) {
  const viewportRef = useRef<LumiViewportHandle | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  const [draftName, setDraftName] = useState('');
  const [draftRole, setDraftRole] = useState('');
  const [draftConfig, setDraftConfig] = useState<CastCharacterSnapshotConfig | null>(null);
  const [draftAssetRefs, setDraftAssetRefs] = useState<CastAssetReferences | null>(null);

  const [loadedHairAsset, setLoadedHairAsset] = useState<LoadedExternalHairAsset | null>(null);
  const [loadedClothAsset, setLoadedClothAsset] = useState<LoadedExternalClothingAsset | null>(null);
  const [loadedAccAsset, setLoadedAccAsset] = useState<LoadedExternalAccessoryAsset | null>(null);
  const [assetStatusMsg, setAssetStatusMsg] = useState<string | null>(null);
  const [assetLoading, setAssetLoading] = useState(false);
  const [editTab, setEditTab] = useState<'identitas' | 'wajah' | 'rambut' | 'pakaian'>('identitas');
  const [notice, setNotice] = useState<string | null>(null);

  // Sync draft state only when selected member or baseline timestamp changes
  useEffect(() => {
    if (!member) {
      setDraftConfig(null);
      setDraftAssetRefs(null);
      setLoadedHairAsset(null);
      setLoadedClothAsset(null);
      setLoadedAccAsset(null);
      setAssetStatusMsg(null);
      setNotice(null);
      return;
    }

    setDraftName(member.name);
    setDraftRole(member.role);
    setDraftConfig(cloneSnapshot(member.snapshotConfig));
    setDraftAssetRefs({ ...member.assetRefs });
    setNotice(null);
    setAssetStatusMsg(null);

    let cancelled = false;
    setAssetLoading(true);
    void (async () => {
      const hairId = member.snapshotConfig.externalConfig.enabled
        ? member.snapshotConfig.externalConfig.activeId
        : null;
      const accId = member.snapshotConfig.externalAccessoryConfig.enabled
        ? member.snapshotConfig.externalAccessoryConfig.activeId
        : null;

      const emptyHair: { asset: LoadedExternalHairAsset | null; record: StoredGlbHairRecord | null; error?: string } = {
        asset: null,
        record: null,
      };
      const [hairRes, clothAsset, accRes] = await Promise.all([
        hairId ? resolveHairAsset(member, hairId) : Promise.resolve(emptyHair),
        isCustomClothingId(member.snapshotConfig.outfitStyle)
          ? resolveClothingAsset(member, member.snapshotConfig.outfitStyle)
          : Promise.resolve(null),
        accId
          ? resolveAccessoryAsset(member, accId)
          : Promise.resolve({ asset: null, record: null }),
      ]);

      if (cancelled) return;
      setLoadedHairAsset(hairRes.asset);
      setLoadedClothAsset(clothAsset);
      setLoadedAccAsset(accRes.asset);
      if (hairRes.error) {
        setAssetStatusMsg(hairRes.error);
      } else if (hairId && !hairRes.asset) {
        setAssetStatusMsg(
          `Aset rambut GLB "${member.snapshotConfig.externalConfig.fileName || hairId}" gagal dimuat.`
        );
      } else {
        setAssetStatusMsg(null);
      }
      setAssetLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [member, resolveAccessoryAsset, resolveClothingAsset, resolveHairAsset]);

  // Apply live isolated config changes to modal 3D viewport
  const syncViewportToDraft = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp || !draftConfig) return;
    vp.setBodyProfile(draftConfig.bodyProfile);
    vp.setBodyScale(draftConfig.bodyScale);
    vp.setSkinColor(draftConfig.skinColor);
    vp.setFaceConfig(draftConfig.faceStyle, draftConfig.eyeConfig);
    vp.setExpressionPreset(draftConfig.expression, draftConfig.expressionIntensity);
    vp.setGaze(draftConfig.gaze.x, draftConfig.gaze.y);
    vp.setAutoBlink(draftConfig.autoBlink);
    vp.setAppearance(
      draftConfig.head,
      draftConfig.accessories,
      {
        asset: draftConfig.externalConfig.enabled ? loadedHairAsset : null,
        config: draftConfig.externalConfig,
      },
      draftConfig.externalAccessoryConfig.enabled && loadedAccAsset
        ? {
            asset: loadedAccAsset,
            config: draftConfig.externalAccessoryConfig,
          }
        : null
    );
    const customFit = isCustomClothingId(draftConfig.outfitStyle)
      ? draftConfig.customOutfitFitMap[draftConfig.outfitStyle] ?? DEFAULT_CUSTOM_CLOTHING_FIT
      : null;
    vp.setOutfit(
      draftConfig.outfitStyle,
      draftConfig.outfitFitting,
      draftConfig.bodyProfile,
      isCustomClothingId(draftConfig.outfitStyle) && loadedClothAsset
        ? { asset: loadedClothAsset, fit: customFit }
        : null
    );
    vp.setMotionMode(draftConfig.motionMode);
  }, [draftConfig, loadedAccAsset, loadedClothAsset, loadedHairAsset]);

  useEffect(() => {
    syncViewportToDraft();
  }, [syncViewportToDraft]);

  useEffect(() => {
    if (!member) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [member, onClose]);

  const matchedSourcePreset = useMemo(() => {
    if (!member?.sourceCharacterId) return null;
    return sourcePresets.find((p) => p.id === member.sourceCharacterId) ?? null;
  }, [member?.sourceCharacterId, sourcePresets]);

  if (!member || !draftConfig || !draftAssetRefs) return null;

  const updateConfig = (updater: (prev: CastCharacterSnapshotConfig) => CastCharacterSnapshotConfig) => {
    setDraftConfig((prev) => (prev ? updater(prev) : prev));
  };

  const handleSelectHairAsset = async (nextHairId: string) => {
    if (!nextHairId) {
      setLoadedHairAsset(null);
      setAssetStatusMsg(null);
      updateConfig((prev) => ({
        ...prev,
        externalConfig: {
          ...prev.externalConfig,
          enabled: false,
          activeId: null,
          fileName: null,
        },
      }));
      setDraftAssetRefs((prev) =>
        prev
          ? {
              ...prev,
              hairAssetId: null,
              hairName: null,
              hairFileName: null,
              hairAssetUrl: null,
            }
          : prev
      );
      return;
    }

    // Only auto-fit when switching to a NEW hair asset (per P1.3 rule: never re-auto-fit existing)
    const isSameHair =
      draftConfig.externalConfig.enabled && draftConfig.externalConfig.activeId === nextHairId;

    setAssetLoading(true);
    const res = await resolveHairAsset(member, nextHairId);
    setAssetLoading(false);

    if (!res.asset || !res.record) {
      setAssetStatusMsg(
        res.error || `Gagal memuat aset rambut GLB "${nextHairId}".`
      );
      return;
    }

    setLoadedHairAsset(res.asset);
    setAssetStatusMsg(null);

    const nextExtCfg = isSameHair
      ? {
          ...draftConfig.externalConfig,
          enabled: true,
          activeId: res.record.id,
          fileName: res.record.fileName,
        }
      : createAutoFittedExternalConfig(
          {
            ...res.record.config,
            enabled: true,
            activeId: res.record.id,
            fileName: res.record.fileName,
          },
          res.asset
        );

    updateConfig((prev) => ({
      ...prev,
      externalConfig: nextExtCfg,
    }));

    setDraftAssetRefs((prev) =>
      prev
        ? {
            ...prev,
            hairAssetId: res.record!.id,
            hairName: res.record!.name,
            hairFileName: res.record!.fileName,
            hairAssetUrl: res.record!.assetUrl ?? null,
          }
        : prev
    );
  };

  const handleManualSmartAutoFitHair = () => {
    if (!draftConfig.externalConfig.enabled || !loadedHairAsset) return;
    const fitted = createAutoFittedExternalConfig(draftConfig.externalConfig, loadedHairAsset);
    updateConfig((prev) => ({ ...prev, externalConfig: fitted }));
    setNotice('Smart Auto-Fit rambut diterapkan untuk aset terpilih.');
  };

  const handleSelectOutfit = async (nextOutfitId: string) => {
    const builtin = CLOTHING_LIBRARY.find((c) => c.id === nextOutfitId);
    if (builtin) {
      setLoadedClothAsset(null);
      updateConfig((prev) => ({
        ...prev,
        outfitStyle: builtin.id,
        outfitFitting: sanitizeOutfitFitting(
          prev.outfitFittingMap[builtin.id] ?? builtin.defaultFitting ?? DEFAULT_OUTFIT_FITTING
        ),
      }));
      setDraftAssetRefs((prev) =>
        prev
          ? {
              ...prev,
              clothingAssetId: null,
              clothingFileName: null,
              clothingAssetUrl: null,
            }
          : prev
      );
      return;
    }

    if (isCustomClothingId(nextOutfitId)) {
      const isSameCloth = draftConfig.outfitStyle === nextOutfitId;
      setAssetLoading(true);
      const asset = await resolveClothingAsset(member, nextOutfitId);
      setAssetLoading(false);
      if (!asset) {
        setAssetStatusMsg(`Aset pakaian kustom "${nextOutfitId}" tidak dapat dimuat.`);
        return;
      }
      setLoadedClothAsset(asset);
      const existingFit = draftConfig.customOutfitFitMap[nextOutfitId];
      const nextFit: CustomClothingFitConfig =
        !isSameCloth || !existingFit
          ? computeSmartAutoClothingFit(asset, draftConfig.bodyProfile)
          : existingFit;
      updateConfig((prev) => ({
        ...prev,
        outfitStyle: nextOutfitId,
        customOutfitFitMap: {
          ...prev.customOutfitFitMap,
          [nextOutfitId]: nextFit,
        },
      }));
      setDraftAssetRefs((prev) =>
        prev
          ? {
              ...prev,
              clothingAssetId: nextOutfitId,
              clothingFileName: nextOutfitId,
            }
          : prev
      );
    }
  };

  const handleManualSmartAutoFitClothing = () => {
    if (!isCustomClothingId(draftConfig.outfitStyle) || !loadedClothAsset) return;
    const fitted = computeSmartAutoClothingFit(loadedClothAsset, draftConfig.bodyProfile);
    updateConfig((prev) => ({
      ...prev,
      customOutfitFitMap: {
        ...prev.customOutfitFitMap,
        [draftConfig.outfitStyle]: fitted,
      },
    }));
    setNotice('Smart Auto-Fit pakaian diterapkan.');
  };

  const handleSelectExternalAccessory = async (nextAccId: string) => {
    if (!nextAccId) {
      setLoadedAccAsset(null);
      updateConfig((prev) => ({
        ...prev,
        externalAccessoryConfig: {
          ...prev.externalAccessoryConfig,
          enabled: false,
          activeId: null,
          fileName: null,
        },
      }));
      setDraftAssetRefs((prev) =>
        prev
          ? {
              ...prev,
              accessoryAssetId: null,
              accessoryFileName: null,
              accessoryAssetUrl: null,
            }
          : prev
      );
      return;
    }

    setAssetLoading(true);
    const res = await resolveAccessoryAsset(member, nextAccId);
    setAssetLoading(false);
    if (!res.asset || !res.record) {
      setAssetStatusMsg(`Aset aksesori GLB "${nextAccId}" gagal dimuat.`);
      return;
    }
    setLoadedAccAsset(res.asset);
    updateConfig((prev) => ({
      ...prev,
      externalAccessoryConfig: {
        ...res.record!.config,
        enabled: true,
        activeId: res.record!.id,
        fileName: res.record!.fileName,
      },
    }));
    setDraftAssetRefs((prev) =>
      prev
        ? {
            ...prev,
            accessoryAssetId: res.record!.id,
            accessoryFileName: res.record!.fileName,
            accessoryAssetUrl: res.record!.assetUrl ?? null,
          }
        : prev
    );
  };

  const handleResetBaseline = () => {
    const restored = onResetToBaseline(member.castId);
    if (!restored) return;
    setDraftName(restored.name);
    setDraftRole(restored.role);
    setDraftConfig(cloneSnapshot(restored.snapshotConfig));
    setDraftAssetRefs({ ...restored.assetRefs });
    setNotice(
      'Pemeran dikembalikan ke baseline Storyboard (tanpa mengubah Character Library).'
    );
  };

  const handleCommitSave = () => {
    const cleanName = draftName.trim() || member.name;
    const cleanRole = draftRole.trim() || member.role;
    const snappedThumb = viewportRef.current?.captureSnapshot() || member.thumbnail || '';
    onSaveChanges({
      castId: member.castId,
      name: cleanName,
      role: cleanRole,
      snapshotConfig: cloneSnapshot(draftConfig),
      assetRefs: { ...draftAssetRefs },
      thumbnail: snappedThumb,
    });
  };

  const activeHeadPresetId =
    HEAD_SHAPE_PRESETS.find(
      (h) =>
        h.id === draftConfig.head.shape &&
        Math.abs(h.config.width - draftConfig.head.width) < 0.02 &&
        Math.abs(h.config.height - draftConfig.head.height) < 0.02 &&
        Math.abs(h.config.depth - draftConfig.head.depth) < 0.02
    )?.id ?? draftConfig.head.shape ?? 'custom';

  const skinColorLower = sanitizeSkinColor(draftConfig.skinColor).toLowerCase();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="episode-cast-modal-title"
        className="w-full max-w-4xl max-h-[94dvh] flex flex-col rounded-xl bg-[#131318] border border-[#26262E] text-[#F4F3EF] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-3.5 sm:px-5 py-3 border-b border-[#26262E] bg-[#0B0B0D] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2
                id="episode-cast-modal-title"
                className="font-display text-base sm:text-lg font-semibold text-[#F8F7F4] truncate"
              >
                {draftName || member.name}
              </h2>
              {member.sourceLocked && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#E5B454]/15 border border-[#E5B454]/40 text-[10px] font-mono text-[#E5B454] shrink-0">
                  <Lock className="w-3 h-3" />
                  Terkunci
                </span>
              )}
              {member.localOverride && (
                <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#26262E] text-[10px] font-mono text-[#F2BA59] shrink-0">
                  Edit Lokal
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#8C8B86] truncate">
              {member.kind === 'library'
                ? 'Salinan Episode Terisolasi · Karakter Permanen tidak berubah'
                : 'NPC Khusus Episode · Snapshot Terisolasi'}
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog pemeran"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] hover:text-[#E5B454] transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        <div className="px-3.5 sm:px-5 border-b border-[#26262E] bg-[#0B0B0D] flex items-center gap-2 overflow-x-auto shrink-0">
          {(
            [
              { id: 'preview', label: 'Preview 3D' },
              { id: 'edit', label: 'Edit Lokal Episode' },
              { id: 'source_detail', label: 'Detail Sumber & Aset' },
            ] as const
          ).map((t) => {
            const active = mode === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeMode(t.id)}
                className={`min-h-[40px] px-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'border-[#E5B454] text-[#E5B454]'
                    : 'border-transparent text-[#8C8B86] hover:text-[#F4F3EF]'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3 sm:p-4">
          {assetStatusMsg && (
            <div
              role="alert"
              className="mb-3 rounded-lg border border-[#F87171]/45 bg-red-500/15 px-3 py-2 text-xs text-[#F87171] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{assetStatusMsg}</span>
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="mb-3 rounded-lg border border-[#4ADE80]/40 bg-emerald-500/15 px-3 py-2 text-xs text-[#4ADE80] flex items-start gap-2"
            >
              <Check className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {mode === 'source_detail' ? (
            <div className="space-y-3 text-xs">
              <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] divide-y divide-[#26262E]">
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[#8C8B86]">Cast ID</span>
                  <span className="font-mono text-[#F4F3EF] break-all">{member.castId}</span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[#8C8B86]">Episode / Draft</span>
                  <span className="font-mono text-[#F4F3EF]">
                    {member.episodeId} · {member.draftId}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[#8C8B86]">Jenis Pemeran</span>
                  <span className="font-medium text-[#E5B454]">
                    {member.kind === 'library' ? 'Karakter Library (Salinan Episode)' : 'NPC Khusus Episode'}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[#8C8B86]">ID Karakter Sumber</span>
                  <span className="font-mono text-[#F4F3EF] break-all">
                    {member.sourceCharacterId || '— (NPC Episode)'}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[#8C8B86]">Status Library Sumber</span>
                  <span className="text-[#F4F3EF]">
                    {matchedSourcePreset
                      ? `${matchedSourcePreset.name} (${matchedSourcePreset.locked ? 'Terkunci' : 'Terbuka'})`
                      : member.kind === 'npc'
                      ? member.promotedLibraryId
                        ? `Disalin ke Library (${member.promotedLibraryId})`
                        : 'Belum di Library (hanya episode)'
                      : 'Tidak ditemukan di Library'}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[#8C8B86]">Referensi Rambut GLB</span>
                  <span className="font-mono text-[#F4F3EF] text-right break-all">
                    {draftAssetRefs.hairFileName || draftAssetRefs.hairAssetId || 'Rambut Cap Bawaan'}
                  </span>
                </div>
                <div className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-[#8C8B86]">Pakaian &amp; Aksesori</span>
                  <span className="font-mono text-[#F4F3EF] text-right break-all">
                    {draftConfig.outfitStyle}
                    {draftAssetRefs.accessoryFileName ? ` + ${draftAssetRefs.accessoryFileName}` : ''}
                  </span>
                </div>
              </div>

              <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold text-[#F8F7F4]">
                    Referensi Shot &amp; Rencana P2 ({member.shotRefs.length})
                  </h3>
                  <Info className="w-3.5 h-3.5 text-[#E5B454]" />
                </div>
                {member.shotRefs.length === 0 ? (
                  <p className="text-[#8C8B86]">
                    Belum ada shot yang merujuk pemeran ini dalam draft storyboard.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {member.shotRefs.map((ref) => (
                      <div
                        key={`${ref.sceneId}-${ref.shotId}`}
                        className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-1"
                      >
                        <div className="font-semibold text-[#F8F7F4]">
                          Adegan {ref.sceneOrder} · {ref.shotTitle}
                        </div>
                        {ref.planning && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-[#8C8B86]">
                            {ref.planning.position && <div>Posisi: {ref.planning.position}</div>}
                            {ref.planning.motion && <div>Gerakan: {ref.planning.motion}</div>}
                            {ref.planning.expression && <div>Ekspresi: {ref.planning.expression}</div>}
                            {ref.planning.camera && <div>Kamera: {ref.planning.camera}</div>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div
              className={
                mode === 'edit'
                  ? 'grid grid-cols-1 md:grid-cols-[minmax(0,320px)_minmax(0,1fr)] gap-3.5 items-start'
                  : 'max-w-md mx-auto space-y-3'
              }
            >
              {/* Left / Top 3D Viewport Stage */}
              <div className="space-y-2.5">
                <div className="relative w-full aspect-[3/4] max-h-[420px] rounded-xl border border-[#26262E] bg-[#0E0E13] overflow-hidden">
                  <LumiViewport
                    ref={viewportRef}
                    initialHead={draftConfig.head}
                    initialAccessories={draftConfig.accessories}
                    initialFaceStyle={draftConfig.faceStyle}
                    initialFaceConfig={draftConfig.eyeConfig}
                    initialExpression={draftConfig.expression}
                    initialExpressionIntensity={draftConfig.expressionIntensity}
                    initialGaze={draftConfig.gaze}
                    initialAutoBlink={draftConfig.autoBlink}
                    initialBodyProfile={draftConfig.bodyProfile}
                    initialBodyScale={draftConfig.bodyScale}
                    initialSkinColor={draftConfig.skinColor}
                    initialOutfitStyle={draftConfig.outfitStyle}
                    initialOutfitFitting={draftConfig.outfitFitting}
                    initialMotionMode={draftConfig.motionMode}
                    initialExternal={{
                      asset: draftConfig.externalConfig.enabled ? loadedHairAsset : null,
                      config: draftConfig.externalConfig,
                    }}
                    initialExternalAccessory={
                      draftConfig.externalAccessoryConfig.enabled && loadedAccAsset
                        ? {
                            asset: loadedAccAsset,
                            config: draftConfig.externalAccessoryConfig,
                          }
                        : null
                    }
                    initialExternalClothing={
                      isCustomClothingId(draftConfig.outfitStyle) && loadedClothAsset
                        ? {
                            asset: loadedClothAsset,
                            fit:
                              draftConfig.customOutfitFitMap[draftConfig.outfitStyle] ??
                              DEFAULT_CUSTOM_CLOTHING_FIT,
                          }
                        : null
                    }
                    onReady={syncViewportToDraft}
                  />
                  {assetLoading && (
                    <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded bg-[#0B0B0D]/85 border border-[#26262E] text-[11px] font-mono text-[#E5B454]">
                      Memuat aset 3D...
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => viewportRef.current?.resetCamera()}
                    className="absolute bottom-2.5 right-2.5 min-h-[36px] px-2.5 py-1.5 rounded-lg bg-[#0B0B0D]/85 border border-[#26262E] text-[11px] font-medium text-[#F4F3EF] hover:border-[#E5B454] hover:text-[#E5B454] transition-colors cursor-pointer"
                  >
                    Reset Kamera
                  </button>
                </div>

                {/* 5 P0 Motion Test Modes */}
                <div className="rounded-lg border border-[#26262E] bg-[#0E0E13] p-2.5 space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#8C8B86]">
                    5 Gerakan Uji (P0 Rig R15)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {MOTION_OPTIONS.map((m) => {
                      const active = draftConfig.motionMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            updateConfig((prev) => ({ ...prev, motionMode: m.id }))
                          }
                          className={`min-h-[36px] px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                              : 'bg-[#131318] text-[#F4F3EF] border-[#26262E] hover:border-[#E5B454]/60'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right Panel: Isolated Episode Editor Controls */}
              {mode === 'edit' && (
                <div className="space-y-3 min-w-0">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {(
                      [
                        { id: 'identitas', label: 'Identitas & Tubuh' },
                        { id: 'wajah', label: 'Kepala & Wajah' },
                        { id: 'rambut', label: 'Rambut & Fit XYZ' },
                        { id: 'pakaian', label: 'Pakaian & Aksesori' },
                      ] as const
                    ).map((sub) => (
                      <button
                        key={sub.id}
                        type="button"
                        onClick={() => setEditTab(sub.id)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                          editTab === sub.id
                            ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                            : 'bg-[#0E0E13] text-[#F4F3EF] border-[#26262E] hover:border-[#E5B454]/60'
                        }`}
                      >
                        {sub.label}
                      </button>
                    ))}
                  </div>

                  {editTab === 'identitas' && (
                    <div className="rounded-xl border border-[#26262E] bg-[#0E0E13] p-3.5 space-y-3.5 text-xs">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <label htmlFor="cast-edit-name" className="block font-semibold text-[#F8F7F4]">
                            Nama Pemeran
                          </label>
                          <input
                            id="cast-edit-name"
                            type="text"
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            maxLength={60}
                            className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#131318] text-xs text-[#F4F3EF] focus:outline-none focus:border-[#E5B454]"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="cast-edit-role" className="block font-semibold text-[#F8F7F4]">
                            Peran di Episode
                          </label>
                          <input
                            id="cast-edit-role"
                            type="text"
                            value={draftRole}
                            onChange={(e) => setDraftRole(e.target.value)}
                            maxLength={60}
                            className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#131318] text-xs text-[#F4F3EF] focus:outline-none focus:border-[#E5B454]"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="cast-edit-type" className="block font-semibold text-[#F8F7F4]">
                          9 Tipe Karakter (Rig R15)
                        </label>
                        <select
                          id="cast-edit-type"
                          value={draftConfig.characterType}
                          onChange={(e) => {
                            const nextType = e.target.value as CastCharacterSnapshotConfig['characterType'];
                            const spec = CHARACTER_TYPE_SPECS[nextType];
                            updateConfig((prev) => ({
                              ...prev,
                              characterType: nextType,
                              bodyProfile: spec.defaultBodyProfile,
                              bodyScale: { ...spec.defaultBodyScale },
                            }));
                          }}
                          className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#131318] text-xs text-[#F4F3EF] focus:outline-none focus:border-[#E5B454]"
                        >
                          {CHARACTER_TYPE_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="cast-edit-body-profile" className="block font-semibold text-[#F8F7F4]">
                          Profil Proporsi Tubuh
                        </label>
                        <select
                          id="cast-edit-body-profile"
                          value={draftConfig.bodyProfile}
                          onChange={(e) =>
                            updateConfig((prev) => ({
                              ...prev,
                              bodyProfile: e.target.value as CastCharacterSnapshotConfig['bodyProfile'],
                            }))
                          }
                          className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#131318] text-xs text-[#F4F3EF] focus:outline-none focus:border-[#E5B454]"
                        >
                          {BODY_PROFILE_OPTIONS.map((bp) => (
                            <option key={bp.id} value={bp.id}>
                              {bp.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {(
                          [
                            { key: 'x', label: 'Lebar Tubuh' },
                            { key: 'y', label: 'Tinggi Tubuh' },
                            { key: 'z', label: 'Tebal Tubuh' },
                          ] as const
                        ).map((axis) => (
                          <label key={axis.key} className="space-y-1 block">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[#8C8B86]">{axis.label}</span>
                              <span className="font-mono text-[#E5B454]">
                                {draftConfig.bodyScale[axis.key].toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.68}
                              max={1.25}
                              step={0.01}
                              value={draftConfig.bodyScale[axis.key]}
                              onChange={(e) =>
                                updateConfig((prev) => ({
                                  ...prev,
                                  bodyScale: {
                                    ...prev.bodyScale,
                                    [axis.key]: Number(e.target.value),
                                  },
                                }))
                              }
                              className="w-full accent-[#E5B454]"
                            />
                          </label>
                        ))}
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#F8F7F4]">Warna Kulit</span>
                          <span className="font-mono uppercase text-[#E5B454]">
                            {skinColorLower}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {SKIN_COLOR_SWATCHES.map((sw) => {
                            const active = skinColorLower === sw.hex.toLowerCase();
                            const bgClass = SKIN_SWATCH_BG_CLASS[sw.hex.toLowerCase()] ?? 'bg-[#ecc0a3]';
                            return (
                              <button
                                key={sw.hex}
                                type="button"
                                title={sw.label}
                                aria-label={`Warna kulit ${sw.label}`}
                                onClick={() =>
                                  updateConfig((prev) => ({
                                    ...prev,
                                    skinColor: sw.hex,
                                  }))
                                }
                                className={`w-7 h-7 rounded-lg border cursor-pointer ${bgClass} ${
                                  active
                                    ? 'border-[#E5B454] ring-2 ring-[#E5B454]/50'
                                    : 'border-[#26262E]'
                                }`}
                              />
                            );
                          })}
                          <input
                            type="color"
                            aria-label="Pilih warna kulit kustom"
                            value={skinColorLower}
                            onChange={(e) =>
                              updateConfig((prev) => ({
                                ...prev,
                                skinColor: sanitizeSkinColor(e.target.value),
                              }))
                            }
                            className="w-8 h-7 p-0 rounded border border-[#26262E] bg-transparent cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {editTab === 'wajah' && (
                    <div className="rounded-xl border border-[#26262E] bg-[#0E0E13] p-3.5 space-y-3.5 text-xs">
                      <div className="space-y-1.5">
                        <label htmlFor="cast-edit-head" className="block font-semibold text-[#F8F7F4]">
                          Bentuk Kepala (Koleksi P0)
                        </label>
                        <select
                          id="cast-edit-head"
                          value={activeHeadPresetId}
                          onChange={(e) => {
                            const found = HEAD_SHAPE_PRESETS.find((h) => h.id === e.target.value);
                            if (found) {
                              updateConfig((prev) => ({
                                ...prev,
                                head: { ...prev.head, ...found.config },
                              }));
                            }
                          }}
                          className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#131318] text-xs text-[#F4F3EF] focus:outline-none focus:border-[#E5B454]"
                        >
                          <option value="custom">Kustom</option>
                          {HEAD_SHAPE_PRESETS.map((hp) => (
                            <option key={hp.id} value={hp.id}>
                              {hp.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {(
                          [
                            { key: 'width', label: 'Lebar Kepala', min: 0.68, max: 0.96 },
                            { key: 'height', label: 'Tinggi Kepala', min: 0.6, max: 0.84 },
                            { key: 'depth', label: 'Kedalaman Kepala', min: 0.64, max: 0.86 },
                          ] as const
                        ).map((dim) => (
                          <label key={dim.key} className="space-y-1 block">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[#8C8B86]">{dim.label}</span>
                              <span className="font-mono text-[#E5B454]">
                                {draftConfig.head[dim.key].toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={dim.min}
                              max={dim.max}
                              step={0.01}
                              value={draftConfig.head[dim.key]}
                              onChange={(e) =>
                                updateConfig((prev) => ({
                                  ...prev,
                                  head: {
                                    ...prev.head,
                                    [dim.key]: Number(e.target.value),
                                  },
                                }))
                              }
                              className="w-full accent-[#E5B454]"
                            />
                          </label>
                        ))}
                      </div>

                      <div className="space-y-1.5">
                        <label htmlFor="cast-edit-eyes" className="block font-semibold text-[#F8F7F4]">
                          Desain Mata (15 Desain P0)
                        </label>
                        <select
                          id="cast-edit-eyes"
                          value={draftConfig.faceStyle}
                          onChange={(e) =>
                            updateConfig((prev) => ({
                              ...prev,
                              faceStyle: e.target.value as FaceStyleId,
                            }))
                          }
                          className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#131318] text-xs text-[#F4F3EF] focus:outline-none focus:border-[#E5B454]"
                        >
                          {EYE_DESIGN_OPTIONS.map((eye) => (
                            <option key={eye.id} value={eye.id}>
                              {eye.label} — {eye.subtitle}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[#F8F7F4]">Warna Iris</span>
                          <span className="font-mono text-[11px] text-[#8C8B86]">
                            {draftConfig.eyeConfig.irisColor}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {IRIS_COLOR_SWATCHES.map((sw) => {
                            const active =
                              draftConfig.eyeConfig.irisColor.toLowerCase() ===
                              sw.value.toLowerCase();
                            const cls =
                              IRIS_SWATCH_BG_CLASS[sw.value.toLowerCase()] ?? 'bg-[#281e22]';
                            return (
                              <button
                                key={sw.value}
                                type="button"
                                title={sw.label}
                                aria-label={`Iris ${sw.label}`}
                                onClick={() =>
                                  updateConfig((prev) => ({
                                    ...prev,
                                    eyeConfig: {
                                      ...prev.eyeConfig,
                                      irisColor: sw.value,
                                    },
                                  }))
                                }
                                className={`w-7 h-7 rounded-lg border cursor-pointer ${cls} ${
                                  active
                                    ? 'border-[#E5B454] ring-2 ring-[#E5B454]/50'
                                    : 'border-[#26262E]'
                                }`}
                              />
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1.5">
                          <label htmlFor="cast-edit-expr" className="block font-semibold text-[#F8F7F4]">
                            21 Ekspresi P0
                          </label>
                          <select
                            id="cast-edit-expr"
                            value={draftConfig.expression}
                            onChange={(e) =>
                              updateConfig((prev) => ({
                                ...prev,
                                expression: e.target.value as ExpressionKey,
                              }))
                            }
                            className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#131318] text-xs text-[#F4F3EF] focus:outline-none focus:border-[#E5B454]"
                          >
                            {EXPRESSION_PRESETS.map((ex) => (
                              <option key={ex.key} value={ex.key}>
                                {ex.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <label className="space-y-1.5 block">
                          <div className="flex items-center justify-between font-semibold text-[#F8F7F4]">
                            <span>Intensitas Ekspresi</span>
                            <span className="font-mono text-[#E5B454]">
                              {Math.round(draftConfig.expressionIntensity * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={draftConfig.expressionIntensity}
                            onChange={(e) =>
                              updateConfig((prev) => ({
                                ...prev,
                                expressionIntensity: Number(e.target.value),
                              }))
                            }
                            className="w-full mt-2 accent-[#E5B454]"
                          />
                        </label>
                      </div>
                    </div>
                  )}

                  {editTab === 'rambut' && (
                    <div className="rounded-xl border border-[#26262E] bg-[#0E0E13] p-3.5 space-y-3.5 text-xs">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <label htmlFor="cast-edit-hair" className="font-semibold text-[#F8F7F4]">
                            Rambut GLB Tersimpan
                          </label>
                          {draftConfig.externalConfig.enabled && loadedHairAsset && (
                            <button
                              type="button"
                              onClick={handleManualSmartAutoFitHair}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E5B454]/50 bg-[#E5B454]/10 text-[11px] font-semibold text-[#E5B454] hover:bg-[#E5B454]/20 cursor-pointer"
                            >
                              <Sparkles className="w-3 h-3" />
                              Smart Auto-Fit
                            </button>
                          )}
                        </div>
                        <select
                          id="cast-edit-hair"
                          value={
                            draftConfig.externalConfig.enabled && draftConfig.externalConfig.activeId
                              ? draftConfig.externalConfig.activeId
                              : ''
                          }
                          onChange={(e) => void handleSelectHairAsset(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#131318] text-xs text-[#F4F3EF] focus:outline-none focus:border-[#E5B454]"
                        >
                          <option value="">Tanpa Rambut GLB</option>
                          {availableHairs.map((h) => (
                            <option key={h.id} value={h.id}>
                              {h.name} ({h.fileName})
                            </option>
                          ))}
                        </select>
                        <p className="text-[11px] text-[#8C8B86]">
                          Fitting XYZ tersimpan tidak di-auto-fit ulang secara otomatis kecuali memilih aset GLB baru atau menekan Smart Auto-Fit.
                        </p>
                      </div>

                      {draftConfig.externalConfig.enabled ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {(
                              [
                                { key: 'posX', label: 'Posisi X', min: -0.4, max: 0.4, step: 0.005 },
                                { key: 'posY', label: 'Posisi Y', min: -0.4, max: 0.4, step: 0.005 },
                                { key: 'posZ', label: 'Posisi Z', min: -0.4, max: 0.4, step: 0.005 },
                                { key: 'rotYDeg', label: 'Rotasi Y (°)', min: -180, max: 180, step: 1 },
                                { key: 'scale', label: 'Skala Global', min: 0.5, max: 1.6, step: 0.01 },
                              ] as const
                            ).map((ctl) => (
                              <label key={ctl.key} className="space-y-1 block">
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="text-[#8C8B86]">{ctl.label}</span>
                                  <span className="font-mono text-[#E5B454]">
                                    {Number(draftConfig.externalConfig[ctl.key]).toFixed(
                                      ctl.key === 'rotYDeg' ? 0 : 3
                                    )}
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={ctl.min}
                                  max={ctl.max}
                                  step={ctl.step}
                                  value={draftConfig.externalConfig[ctl.key]}
                                  onChange={(e) =>
                                    updateConfig((prev) => ({
                                      ...prev,
                                      externalConfig: {
                                        ...prev.externalConfig,
                                        [ctl.key]: Number(e.target.value),
                                      },
                                    }))
                                  }
                                  className="w-full accent-[#E5B454]"
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="text-[11px] text-[#8C8B86] rounded-lg border border-[#26262E] bg-[#131318] p-3">
                          Pilih aset rambut GLB di atas untuk mengatur posisi XYZ, rotasi, dan skala rambut.
                        </div>
                      )}
                    </div>
                  )}

                  {editTab === 'pakaian' && (
                    <div className="rounded-xl border border-[#26262E] bg-[#0E0E13] p-3.5 space-y-3.5 text-xs">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <label htmlFor="cast-edit-outfit" className="font-semibold text-[#F8F7F4]">
                            Koleksi Pakaian (Lama &amp; Baru P0)
                          </label>
                          {isCustomClothingId(draftConfig.outfitStyle) && loadedClothAsset && (
                            <button
                              type="button"
                              onClick={handleManualSmartAutoFitClothing}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E5B454]/50 bg-[#E5B454]/10 text-[11px] font-semibold text-[#E5B454] hover:bg-[#E5B454]/20 cursor-pointer"
                            >
                              <Sparkles className="w-3 h-3" />
                              Smart Outfit Fit
                            </button>
                          )}
                        </div>
                        <select
                          id="cast-edit-outfit"
                          value={draftConfig.outfitStyle}
                          onChange={(e) => void handleSelectOutfit(e.target.value)}
                          className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#131318] text-xs text-[#F4F3EF] focus:outline-none focus:border-[#E5B454]"
                        >
                          {CLOTHING_LIBRARY.map((cloth) => (
                            <option key={cloth.id} value={cloth.id}>
                              {cloth.name}
                            </option>
                          ))}
                          {modularClothingItems.map((m) => {
                            const val =
                              typeof m.payload?.outfitStyle === 'string'
                                ? m.payload.outfitStyle
                                : m.id;
                            return (
                              <option key={m.id} value={val}>
                                {m.name} (Library Kustom)
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {(
                          [
                            { key: 'shirtOversize', label: 'Oversize Atasan', min: 0.8, max: 1.35 },
                            { key: 'shirtLength', label: 'Panjang Atasan', min: 0.8, max: 1.3 },
                            { key: 'sleeveSpread', label: 'Lebar Lengan', min: 0.75, max: 1.35 },
                            { key: 'jeansBaggy', label: 'Baggy Bawahan', min: 0.8, max: 1.35 },
                          ] as const
                        ).map((ctl) => (
                          <label key={ctl.key} className="space-y-1 block">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-[#8C8B86]">{ctl.label}</span>
                              <span className="font-mono text-[#E5B454]">
                                {Number(draftConfig.outfitFitting[ctl.key] ?? 1).toFixed(2)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={ctl.min}
                              max={ctl.max}
                              step={0.01}
                              value={Number(draftConfig.outfitFitting[ctl.key] ?? 1)}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                updateConfig((prev) => {
                                  const nextFit = sanitizeOutfitFitting({
                                    ...prev.outfitFitting,
                                    [ctl.key]: val,
                                  });
                                  return {
                                    ...prev,
                                    outfitFitting: nextFit,
                                    outfitFittingMap: {
                                      ...prev.outfitFittingMap,
                                      [prev.outfitStyle]: nextFit,
                                    },
                                  };
                                });
                              }}
                              className="w-full accent-[#E5B454]"
                            />
                          </label>
                        ))}
                      </div>

                      <div className="space-y-2">
                        <span className="block font-semibold text-[#F8F7F4]">
                          Aksesori Bawaan P0
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {ACCESSORY_OPTIONS.map((opt) => {
                            const key: keyof AccessoryConfig = opt.key;
                            const active = Boolean(draftConfig.accessories[key]);
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                onClick={() =>
                                  updateConfig((prev) => ({
                                    ...prev,
                                    accessories: {
                                      ...prev.accessories,
                                      [key]: !prev.accessories[key],
                                    },
                                  }))
                                }
                                className={`min-h-[36px] px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer ${
                                  active
                                    ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                                    : 'bg-[#131318] text-[#F4F3EF] border-[#26262E]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {availableAccessories.length > 0 && (
                        <div className="space-y-1.5">
                          <label htmlFor="cast-edit-glb-acc" className="block font-semibold text-[#F8F7F4]">
                            Aksesori GLB Tersimpan
                          </label>
                          <select
                            id="cast-edit-glb-acc"
                            value={
                              draftConfig.externalAccessoryConfig.enabled &&
                              draftConfig.externalAccessoryConfig.activeId
                                ? draftConfig.externalAccessoryConfig.activeId
                                : ''
                            }
                            onChange={(e) => void handleSelectExternalAccessory(e.target.value)}
                            className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#131318] text-xs text-[#F4F3EF] focus:outline-none focus:border-[#E5B454]"
                          >
                            <option value="">Tanpa Aksesori GLB</option>
                            {availableAccessories.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name} ({a.fileName})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-3.5 sm:px-5 py-3 border-t border-[#26262E] bg-[#0B0B0D] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            {mode !== 'edit' ? (
              <button
                type="button"
                onClick={() => onChangeMode('edit')}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#E5B454]/60 bg-[#E5B454]/10 text-xs font-semibold text-[#E5B454] hover:bg-[#E5B454]/20 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sliders className="w-3.5 h-3.5" />
                Edit Pemeran Ini
              </button>
            ) : (
              <button
                type="button"
                onClick={handleResetBaseline}
                className="min-h-[42px] px-3.5 py-2 rounded-lg border border-[#26262E] bg-[#131318] text-xs font-semibold text-[#F4F3EF] hover:border-[#E5B454] hover:text-[#E5B454] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset sesuai Storyboard
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 ml-auto flex-wrap">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-[#26262E] bg-[#131318] text-xs font-semibold text-[#F4F3EF] hover:border-[#E5B454] cursor-pointer"
            >
              {mode === 'edit' ? 'Batal' : 'Tutup'}
            </button>
            {mode === 'edit' && (
              <button
                type="button"
                onClick={handleCommitSave}
                className="min-h-[42px] px-4 py-2 rounded-lg bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Simpan Perubahan
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
