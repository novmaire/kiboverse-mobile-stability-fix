import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Dices,
  Download,
  Footprints,
  Heart,
  Layers,
  Lock,
  Palette,
  Pencil,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Shirt,
  Shuffle,
  Sliders,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  CHARACTER_TYPE_OPTIONS,
  CHARACTER_TYPE_SPECS,
  type BodyProfileId,
  type CharacterTypeId,
} from '../studio/bodyProfile';
import {
  AGE_GROUP_LABELS,
  CLOTHING_LIBRARY_CATEGORIES,
  DEFAULT_MATERIAL_OVERRIDE,
  FIT_MODE_OFFSETS,
  FULL_SLOT_LIST,
  GENDER_LABELS,
  NPC_ROLE_OPTIONS,
  OUTFIT_CONTEXT_OPTIONS,
  SMART_COLOR_HARMONIES,
  SMART_MIX_MATCH_STYLES,
  type ActiveOutfitComposition,
  type AgeGroupTag,
  type ClothingAssetMetadata,
  type ClothingLibraryCategory,
  type ClothingMaterialOverride,
  type ClothingSlot,
  type FitMode,
  type FormalityTag,
  type GenderTag,
  type NpcRoleTag,
  type OutfitContextTag,
  type SmartColorHarmony,
  type SmartFitV2Config,
  type SmartMixMatchStyle,
  filterClothingCatalog,
  getAssetsForSlot,
  isAssetCompatibleWithBodyType,
  isMaterialOverrideModified,
  makeSmartFitV2Key,
  resolveClothingByRoleAndContext,
  resolveLayeredSlots,
  resolveSmartFitV2ForBodyType,
} from '../studio/clothingCatalog';
import { DEFAULT_OUTFIT_FITTING, type OutfitId } from '../studio/clothingEngine';
import {
  enqueueThumbnailRender,
  getCachedThumbnail,
  getClothingSlotPartThumbnail,
  getClothingSlotPartThumbnailKey,
  getOutfitThumbnail,
  setThumbnailQueuePaused,
} from '../studio/thumbnailRenderer';

export interface ClothingLibraryV2PanelProps {
  catalog: ClothingAssetMetadata[];
  composition: ActiveOutfitComposition;
  bodyType: CharacterTypeId;
  bodyProfile: BodyProfileId;
  smartFitV2Map: Record<string, SmartFitV2Config>;
  favoriteIds: Set<string>;
  activeCharacterLocked: boolean;
  activeCharacterName: string;
  canUndo?: boolean;
  busy?: boolean;
  notice?: string | null;
  error?: string | null;
  onApplyAsset: (asset: ClothingAssetMetadata) => void;
  onRemoveSlot: (slot: Exclude<ClothingSlot, 'full_outfit'>) => void;
  onToggleSlotLock?: (slot: ClothingSlot) => void;
  onSetBarefoot?: () => void;
  onSmartMixMatch?: (opts: {
    style: SmartMixMatchStyle;
    colorHarmony: SmartColorHarmony;
    role: NpcRoleTag | 'any';
    context: OutfitContextTag | 'any';
    reshuffle?: boolean;
  }) => { ok: boolean; status: string; reason?: string } | void;
  onUndoComposition?: () => void;
  onSwitchMode: (mode: 'full_outfit' | 'mix_match') => void;
  onSavePreset: (
    name: string,
    metadata?: { roles?: NpcRoleTag[]; contexts?: OutfitContextTag[]; formality?: FormalityTag }
  ) => void;
  onChangeSmartFitV2: (assetId: string, bodyType: CharacterTypeId, next: SmartFitV2Config) => void;
  onResetSmartFitV2: (assetId: string, bodyType: CharacterTypeId) => void;
  onChangeMaterialOverride: (assetId: string, next: ClothingMaterialOverride) => void;
  onResetMaterialOverride: (assetId: string) => void;
  onToggleFavorite: (assetId: string) => void;
  onRenameAsset: (asset: ClothingAssetMetadata, nextName: string) => void;
  onDuplicateAsset: (asset: ClothingAssetMetadata) => void;
  onDeleteAsset: (asset: ClothingAssetMetadata) => void;
  onImportFiles: (files: File[]) => void;
  onImportZip: (file: File) => void;
  onExportAssetZip: (asset: ClothingAssetMetadata) => void;
  onExportActiveGlb: () => void;
}

const FORMALITY_OPTIONS: Array<{ id: FormalityTag; label: string }> = [
  { id: 'formal', label: 'Formal' },
  { id: 'semi_formal', label: 'Semi-Formal' },
  { id: 'casual', label: 'Kasual' },
  { id: 'workwear', label: 'Kerja' },
  { id: 'uniform', label: 'Seragam' },
  { id: 'homewear', label: 'Rumahan' },
  { id: 'sportswear', label: 'Olahraga' },
];

function CompactSlider({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="space-y-0.5 min-w-0">
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <span className="text-[#C7C5BE] truncate">{label}</span>
        <span className="text-[#E5B454] tabular-nums shrink-0">{format(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 accent-[#E5B454] cursor-pointer"
      />
    </div>
  );
}

/**
 * Mobile-optimized lazy 3D thumbnail:
 * - Zero synchronous WebGL renders on panel open (prevents iPhone freeze!)
 * - Uses IntersectionObserver + single-job-per-frame idle queue
 * - Caches rendered PNG data URLs in memory across opens
 */
function LazyAssetThumbnail({
  asset,
  bodyProfile,
  className = 'w-full h-full object-contain',
  compact = false,
}: {
  asset: ClothingAssetMetadata;
  bodyProfile: BodyProfileId;
  className?: string;
  compact?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const assetRef = useRef(asset);
  assetRef.current = asset;
  const [inView, setInView] = useState(false);

  const assetId = asset.id;
  const assetCategory = asset.category;
  const assetOriginOutfitId = asset.originOutfitId;
  const assetProceduralPart = asset.proceduralPart;
  const assetThumbDataUrl = asset.thumbnailDataUrl;
  const assetThumbPath = asset.thumbnailPath;

  const isPart = Boolean(
    assetProceduralPart && assetProceduralPart !== 'full' && assetProceduralPart !== 'socks'
  );
  const isFullProc =
    assetOriginOutfitId &&
    (assetOriginOutfitId === 'lumi_pastel_default' ||
      assetCategory === 'full_outfit' ||
      assetProceduralPart === 'full');

  const cacheKey = useMemo(() => {
    if (assetThumbDataUrl || assetThumbPath) return null;
    if (isPart && assetProceduralPart) {
      return getClothingSlotPartThumbnailKey(assetId, assetProceduralPart, bodyProfile);
    }
    if (isFullProc && assetOriginOutfitId) {
      return `outfit:${assetOriginOutfitId}:${bodyProfile}:1.00:1.00:1.00:1.00:0.000:1.00`;
    }
    return null;
  }, [assetId, assetOriginOutfitId, assetProceduralPart, assetThumbDataUrl, assetThumbPath, bodyProfile, isPart, isFullProc]);

  const [thumbUrl, setThumbUrl] = useState<string | null>(() => {
    if (assetThumbDataUrl) return assetThumbDataUrl;
    if (assetThumbPath) return assetThumbPath;
    if (cacheKey) return getCachedThumbnail(cacheKey);
    return null;
  });

  useEffect(() => {
    if (assetThumbDataUrl) {
      setThumbUrl((prev) => (prev === assetThumbDataUrl ? prev : assetThumbDataUrl));
      return;
    }
    if (assetThumbPath) {
      setThumbUrl((prev) => (prev === assetThumbPath ? prev : assetThumbPath));
      return;
    }
    if (cacheKey) {
      const hit = getCachedThumbnail(cacheKey);
      if (hit) {
        setThumbUrl((prev) => (prev === hit ? prev : hit));
        return;
      }
    }
    setThumbUrl(null);
  }, [assetThumbDataUrl, assetThumbPath, cacheKey]);

  useEffect(() => {
    if (thumbUrl || !cacheKey) return;
    const el = containerRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: '120px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [thumbUrl, cacheKey]);

  useEffect(() => {
    if (!inView || thumbUrl || !cacheKey) return;
    const cancel = enqueueThumbnailRender(
      cacheKey,
      () => {
        const cur = assetRef.current;
        if (isPart) {
          return getClothingSlotPartThumbnail(cur, bodyProfile);
        }
        return getOutfitThumbnail(cur.originOutfitId as OutfitId, DEFAULT_OUTFIT_FITTING, bodyProfile);
      },
      (url) => {
        if (url) setThumbUrl(url);
      }
    );
    return cancel;
  }, [inView, thumbUrl, cacheKey, bodyProfile, isPart]);

  if (thumbUrl) {
    return (
      <div ref={containerRef} className="w-full h-full flex items-center justify-center bg-[#f1f3f8]">
        <img
          src={thumbUrl}
          alt={asset.name}
          loading="lazy"
          decoding="async"
          className={className}
        />
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="w-full h-full flex flex-col items-center justify-center gap-1 bg-[#16161D] text-[#C7C5BE]"
    >
      <div
        className={`${compact ? 'w-5 h-5' : 'w-8 h-8'} rounded-full border border-white/15`}
        style={{ backgroundColor: asset.primaryColor }}
      />
      {!compact && (
        <span className="text-[9px] text-[#8C8B86] text-center px-1 truncate max-w-full">
          {asset.subcategory}
        </span>
      )}
    </div>
  );
}

export function ClothingLibraryV2Panel({
  catalog,
  composition,
  bodyType,
  bodyProfile,
  smartFitV2Map,
  favoriteIds,
  activeCharacterLocked,
  activeCharacterName,
  canUndo = false,
  busy = false,
  notice,
  error,
  onApplyAsset,
  onRemoveSlot,
  onToggleSlotLock,
  onSetBarefoot,
  onSmartMixMatch,
  onUndoComposition,
  onSwitchMode,
  onSavePreset,
  onChangeSmartFitV2,
  onResetSmartFitV2,
  onChangeMaterialOverride,
  onResetMaterialOverride,
  onToggleFavorite,
  onRenameAsset,
  onDuplicateAsset,
  onDeleteAsset,
  onImportFiles,
  onImportZip,
  onExportAssetZip,
  onExportActiveGlb,
}: ClothingLibraryV2PanelProps) {
  // Direct Slot Picker state (PDF §01)
  const [openPickerSlot, setOpenPickerSlot] = useState<ClothingSlot | null>(null);

  // Smart Mix & Match state (PDF §03 & §06)
  const [showSmartPanel, setShowSmartPanel] = useState(false);
  const [smartStyle, setSmartStyle] = useState<SmartMixMatchStyle>('auto');
  const [smartColor, setSmartColor] = useState<SmartColorHarmony>('auto');
  const [smartRole, setSmartRole] = useState<NpcRoleTag | 'any'>('any');
  const [smartContext, setSmartContext] = useState<OutfitContextTag | 'any'>('any');
  const [smartStatusMsg, setSmartStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Collapsible secondary sections (collapsed by default -> super fast on iPhone!)
  const [showMainCatalog, setShowMainCatalog] = useState(false);
  const [showFitPanel, setShowFitPanel] = useState(false);
  const [showMatPanel, setShowMatPanel] = useState(false);
  const [showRoleResolver, setShowRoleResolver] = useState(false);

  // Main catalog management filters
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<ClothingLibraryCategory | 'all'>('all');
  const [gender, setGender] = useState<GenderTag | 'all'>('all');
  const [ageGroup, setAgeGroup] = useState<AgeGroupTag | 'all'>('all');
  const [filterBodyType, setFilterBodyType] = useState<CharacterTypeId | 'all'>('all');
  const [roleFilter, setRoleFilter] = useState<NpcRoleTag | 'all'>('all');
  const [contextFilter, setContextFilter] = useState<OutfitContextTag | 'all'>('all');
  const [formalityFilter, setFormalityFilter] = useState<FormalityTag | 'all'>('all');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const [resolverRole, setResolverRole] = useState<NpcRoleTag>('mayor');
  const [resolverContext, setResolverContext] = useState<OutfitContextTag>('formal_event');
  const [saveOpen, setSaveOpen] = useState(false);
  const [presetName, setPresetName] = useState('');

  const [selectedFitAssetId, setSelectedFitAssetId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const glbInputRef = useRef<HTMLInputElement | null>(null);
  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const scrollResumeTimerRef = useRef<number>(0);

  const handleCatalogScroll = useCallback(() => {
    setThumbnailQueuePaused(true);
    if (scrollResumeTimerRef.current) {
      window.clearTimeout(scrollResumeTimerRef.current);
    }
    scrollResumeTimerRef.current = window.setTimeout(() => {
      scrollResumeTimerRef.current = 0;
      setThumbnailQueuePaused(false);
    }, 220);
  }, []);

  useEffect(() => {
    const el = rootRef.current?.closest('.overflow-y-auto') as HTMLElement | null;
    if (el) {
      el.addEventListener('scroll', handleCatalogScroll, { passive: true });
    }
    return () => {
      if (el) {
        el.removeEventListener('scroll', handleCatalogScroll);
      }
      if (scrollResumeTimerRef.current) {
        window.clearTimeout(scrollResumeTimerRef.current);
        scrollResumeTimerRef.current = 0;
      }
      setThumbnailQueuePaused(false);
    };
  }, [handleCatalogScroll]);

  useEffect(() => {
    if (!openPickerSlot || !pickerRef.current) return;
    const rafId = window.requestAnimationFrame(() => {
      pickerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [openPickerSlot]);

  const catalogById = useMemo(() => {
    const map = new Map<string, ClothingAssetMetadata>();
    for (const item of catalog) map.set(item.id, item);
    return map;
  }, [catalog]);

  const filteredCatalog = useMemo(
    () =>
      filterClothingCatalog(catalog, {
        search,
        category,
        gender,
        ageGroup,
        bodyType: filterBodyType,
        role: roleFilter,
        context: contextFilter,
        formality: formalityFilter,
        favoritesOnly,
        favoriteIds,
      }),
    [
      catalog,
      search,
      category,
      gender,
      ageGroup,
      filterBodyType,
      roleFilter,
      contextFilter,
      formalityFilter,
      favoritesOnly,
      favoriteIds,
    ]
  );

  const activeLayers = useMemo(
    () => resolveLayeredSlots(composition, catalogById),
    [composition, catalogById]
  );

  const pickerAssets = useMemo(() => {
    if (!openPickerSlot) return [];
    return getAssetsForSlot(openPickerSlot, catalog, bodyType);
  }, [openPickerSlot, catalog, bodyType]);

  const roleResolution = useMemo(
    () =>
      resolveClothingByRoleAndContext(
        { role: resolverRole, context: resolverContext, bodyType },
        catalog
      ),
    [resolverRole, resolverContext, bodyType, catalog]
  );

  const editableAssetId = useMemo(() => {
    if (selectedFitAssetId && catalogById.has(selectedFitAssetId)) return selectedFitAssetId;
    if (composition.mode === 'mix_match' && activeLayers.length > 0) {
      return activeLayers[activeLayers.length - 1].asset.id;
    }
    return composition.baseOutfitId;
  }, [selectedFitAssetId, catalogById, composition, activeLayers]);

  const editableAsset = catalogById.get(editableAssetId) ?? null;

  const activeFitV2 = useMemo(
    () =>
      resolveSmartFitV2ForBodyType(
        editableAssetId,
        bodyType,
        smartFitV2Map,
        editableAsset?.defaultFitting
      ),
    [editableAssetId, bodyType, smartFitV2Map, editableAsset]
  );

  const activeMaterialOverride = useMemo<ClothingMaterialOverride>(
    () => composition.materialOverrides?.[editableAssetId] ?? { ...DEFAULT_MATERIAL_OVERRIDE },
    [composition.materialOverrides, editableAssetId]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: catalog.length };
    for (const c of CLOTHING_LIBRARY_CATEGORIES) counts[c.id] = 0;
    for (const item of catalog) {
      counts[item.category] = (counts[item.category] ?? 0) + 1;
      if (item.category === 'full_outfit' && item.formality === 'homewear') {
        counts.homewear = (counts.homewear ?? 0) + 1;
      }
    }
    return counts;
  }, [catalog]);

  const getActiveAssetForSlot = (slot: ClothingSlot): ClothingAssetMetadata | null => {
    if (slot === 'full_outfit') {
      if (composition.mode === 'full_outfit' || composition.keepBaseOutfit) {
        return catalogById.get(composition.baseOutfitId) ?? null;
      }
      return null;
    }
    if (slot === 'footwear' && composition.barefoot) {
      return null;
    }
    const id = composition.slots[slot];
    if (id) return catalogById.get(id) ?? null;
    // When wearing a full_outfit without overrides, infer matching built-in shoe/sock visual
    if (composition.mode === 'full_outfit' || composition.keepBaseOutfit) {
      if (slot === 'footwear' && !composition.barefoot) {
        return (
          catalog.find(
            (c) => c.originOutfitId === composition.baseOutfitId && c.clothingSlot === 'footwear'
          ) ?? null
        );
      }
      if (slot === 'socks' && composition.baseOutfitId === 'lumi_pastel_default') {
        return catalogById.get('builtin_sock_lumi_daisy') ?? null;
      }
    }
    return null;
  };

  const hasImplicitBuiltinFootwear =
    !composition.barefoot &&
    !composition.slots.footwear &&
    (composition.mode === 'full_outfit' || Boolean(composition.keepBaseOutfit)) &&
    composition.baseOutfitId === 'lumi_pastel_default';

  const isAssetActive = (asset: ClothingAssetMetadata): boolean => {
    if (composition.mode === 'full_outfit') {
      return asset.originOutfitId === composition.baseOutfitId || asset.id === composition.baseOutfitId;
    }
    if (asset.clothingSlot === 'full_outfit') return false;
    return composition.slots[asset.clothingSlot] === asset.id;
  };

  const handleSelectFromPicker = (asset: ClothingAssetMetadata) => {
    onApplyAsset(asset);
    setSelectedFitAssetId(asset.id);
    // Auto-close slot picker immediately after selecting (PDF §01)
    setOpenPickerSlot(null);
  };

  const handleRunSmartMix = (reshuffle = false) => {
    if (!onSmartMixMatch) return;
    const res = onSmartMixMatch({
      style: smartStyle,
      colorHarmony: smartColor,
      role: smartRole,
      context: smartContext,
      reshuffle,
    });
    if (res) {
      setSmartStatusMsg({
        ok: res.ok && res.status !== 'missing_asset',
        text: res.reason || (reshuffle ? 'Outfit berhasil diacak ulang.' : 'Outfit otomatis diterapkan.'),
      });
    }
  };

  const updateFit = (patch: Partial<SmartFitV2Config>) => {
    if (!editableAssetId) return;
    onChangeSmartFitV2(editableAssetId, bodyType, {
      ...activeFitV2,
      ...patch,
      fittedBodyType: bodyType,
    });
  };

  const updateMat = (patch: Partial<ClothingMaterialOverride>) => {
    if (!editableAssetId) return;
    onChangeMaterialOverride(editableAssetId, {
      ...activeMaterialOverride,
      enabled: true,
      ...patch,
    });
  };

  const bodyLabel = CHARACTER_TYPE_SPECS[bodyType]?.label ?? bodyType;
  const openSlotMeta = FULL_SLOT_LIST.find((s) => s.slot === openPickerSlot) ?? null;

  return (
    <div
      ref={rootRef}
      className="space-y-3 border-b border-[#26262E] pb-4 mb-4 min-w-0 max-w-full overflow-x-hidden"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E5B454]">
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Clothing &amp; Accessories Library V2</span>
          </div>
          <p className="text-[10px] text-[#8C8B86] mt-0.5 truncate">
            {catalog.length} aset · Tubuh: {bodyLabel}
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {canUndo && onUndoComposition && (
            <button
              type="button"
              onClick={onUndoComposition}
              title="Batalkan perubahan terakhir"
              className="inline-flex items-center gap-1 rounded-md border border-[#26262E] bg-[#131318] px-2 py-1 text-[10px] text-[#F4F3EF] hover:border-[#E5B454]/60 cursor-pointer"
            >
              <Undo2 className="w-3 h-3" />
              Undo
            </button>
          )}
          <button
            type="button"
            onClick={onExportActiveGlb}
            disabled={busy}
            title="Export outfit aktif ke GLB"
            className="inline-flex items-center gap-1 rounded-md border border-[#26262E] bg-[#131318] px-2 py-1 text-[10px] text-[#F4F3EF] hover:border-[#E5B454]/60 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3 h-3" />
            GLB
          </button>
        </div>
      </div>

      {/* Permanent Character Protection Notice */}
      {activeCharacterLocked && (
        <div className="flex items-start gap-2 rounded-lg border border-[#E5B454]/40 bg-[#E5B454]/10 px-2.5 py-2 text-[10px] text-[#F4F3EF]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#E5B454] shrink-0 mt-0.5" />
          <span className="leading-snug">
            Karakter permanen <strong>{activeCharacterName}</strong> terkunci &amp; terlindungi. Mengubah pakaian akan membuat salinan aman tanpa menimpa aslinya.
          </span>
        </div>
      )}

      {/* Status Notice / Error */}
      {notice && (
        <div className="rounded-lg border border-[#34D399]/40 bg-[#34D399]/10 px-2.5 py-1.5 text-[10px] text-[#A7F3D0]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-[#F87171]/40 bg-[#F87171]/10 px-2.5 py-1.5 text-[10px] text-[#FCA5A5]">
          {error}
        </div>
      )}

      {/* Mode Switch */}
      <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#131318] p-1 border border-[#26262E]">
        <button
          type="button"
          onClick={() => onSwitchMode('full_outfit')}
          className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
            composition.mode === 'full_outfit'
              ? 'bg-[#E5B454] text-[#0B0B0D]'
              : 'text-[#C7C5BE] hover:text-[#F4F3EF]'
          }`}
        >
          Full Outfit Mode
        </button>
        <button
          type="button"
          onClick={() => onSwitchMode('mix_match')}
          className={`rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
            composition.mode === 'mix_match'
              ? 'bg-[#E5B454] text-[#0B0B0D]'
              : 'text-[#C7C5BE] hover:text-[#F4F3EF]'
          }`}
        >
          Mix &amp; Match Mode
        </button>
      </div>

      {/* ================================================================= */}
      {/* 01 / SLOT AKTIF — PERMANENT DIRECT PICKER (ALL 12 SLOTS)          */}
      {/* ================================================================= */}
      <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-[#E5B454]">
            Slot Aktif (Klik untuk Pilih / Ganti)
          </span>
          <button
            type="button"
            onClick={() => setSaveOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded border border-[#E5B454]/50 bg-[#E5B454]/10 px-2 py-0.5 text-[10px] font-semibold text-[#E5B454] hover:bg-[#E5B454]/20 cursor-pointer"
          >
            <Save className="w-3 h-3" />
            Simpan Outfit
          </button>
        </div>

        {saveOpen && (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Nama preset outfit baru..."
              className="flex-1 min-w-0 rounded border border-[#26262E] bg-[#0B0B0D] px-2 py-1 text-[11px] text-[#F4F3EF] placeholder:text-[#666560] focus:outline-none focus:border-[#E5B454]"
            />
            <button
              type="button"
              onClick={() => {
                const trimmed = presetName.trim();
                if (!trimmed) return;
                onSavePreset(trimmed, {
                  roles: smartRole !== 'any' ? [smartRole] : undefined,
                  contexts: smartContext !== 'any' ? [smartContext] : undefined,
                });
                setPresetName('');
                setSaveOpen(false);
              }}
              disabled={busy || !presetName.trim()}
              className="rounded bg-[#E5B454] px-2.5 py-1 text-[10px] font-semibold text-[#0B0B0D] cursor-pointer disabled:opacity-40"
            >
              Simpan
            </button>
          </div>
        )}

        {/* Focused Direct Slot Picker Sheet (rendered above grid so it's immediately visible; auto-closes on select!) */}
        {openPickerSlot && openSlotMeta && (
          <div
            ref={pickerRef}
            className="rounded-lg border-2 border-[#E5B454] bg-[#0B0B0D] p-2.5 space-y-2 shadow-lg"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#E5B454] truncate">
                  Pilih {openSlotMeta.label}
                </div>
                <div className="text-[9px] text-[#8C8B86]">
                  {pickerAssets.length} aset kompatibel · {bodyLabel}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpenPickerSlot(null)}
                className="p-1 rounded border border-[#26262E] text-[#C7C5BE] hover:text-[#F4F3EF] cursor-pointer"
                title="Tutup pemilih slot"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Explicit remove / barefoot options */}
            {openPickerSlot !== 'full_outfit' && (
              <div className="flex items-center gap-1.5">
                {openPickerSlot === 'footwear' && onSetBarefoot && (
                  <button
                    type="button"
                    onClick={() => {
                      onSetBarefoot();
                      setOpenPickerSlot(null);
                    }}
                    className={`flex-1 rounded border px-2 py-1 text-[10px] font-semibold cursor-pointer ${
                      composition.barefoot
                        ? 'border-[#E5B454] bg-[#E5B454]/20 text-[#E5B454]'
                        : 'border-[#26262E] bg-[#131318] text-[#C7C5BE] hover:border-[#E5B454]/60'
                    }`}
                  >
                    Tanpa Sepatu
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onRemoveSlot(openPickerSlot as Exclude<ClothingSlot, 'full_outfit'>);
                    setOpenPickerSlot(null);
                  }}
                  className="flex-1 rounded border border-[#26262E] bg-[#131318] px-2 py-1 text-[10px] text-[#FCA5A5] hover:border-[#F87171]/60 cursor-pointer"
                >
                  Lepas {openSlotMeta.shortLabel}
                </button>
              </div>
            )}

            {pickerAssets.length === 0 ? (
              <div className="rounded border border-dashed border-[#26262E] bg-[#131318] p-3 text-center space-y-1">
                <div className="text-[10px] font-semibold text-[#FBBF24]">missing_asset</div>
                <p className="text-[9px] text-[#8C8B86]">
                  Belum ada aset pada kategori {openSlotMeta.label} untuk tipe tubuh {bodyLabel}. Impor aset melalui Katalog Utama di bawah.
                </p>
              </div>
            ) : (
              <div
                onScroll={handleCatalogScroll}
                className="grid grid-cols-2 gap-1.5 max-h-64 overflow-y-auto overscroll-contain pr-0.5"
              >
                {pickerAssets.map((asset) => {
                  const active = isAssetActive(asset);
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => handleSelectFromPicker(asset)}
                      className={`flex flex-col overflow-hidden rounded-lg border text-left cursor-pointer transition-colors ${
                        active
                          ? 'border-[#E5B454] bg-[#1B1A16]'
                          : 'border-[#26262E] bg-[#131318] hover:border-[#E5B454]/60'
                      }`}
                    >
                      <div className="aspect-square w-full overflow-hidden bg-[#16161D] relative">
                        <LazyAssetThumbnail asset={asset} bodyProfile={bodyProfile} />
                        {active && (
                          <span className="absolute top-1 right-1 rounded bg-[#E5B454] p-0.5 text-[#0B0B0D]">
                            <Check className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="p-1.5 space-y-0.5 min-w-0">
                        <div className="text-[10px] font-semibold text-[#F4F3EF] truncate">
                          {asset.name}
                        </div>
                        <div className="flex items-center gap-1 text-[9px] text-[#8C8B86] truncate">
                          <span
                            className="w-2 h-2 rounded-full border border-white/20 shrink-0"
                            style={{ backgroundColor: asset.primaryColor }}
                          />
                          <span className="truncate">{asset.subcategory}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5">
          {FULL_SLOT_LIST.map((slotMeta) => {
            const activeAsset = getActiveAssetForSlot(slotMeta.slot);
            const isImplicitBuiltinShoe =
              slotMeta.slot === 'footwear' && !activeAsset && hasImplicitBuiltinFootwear;
            const isLocked = Boolean(composition.lockedSlots?.[slotMeta.slot]);
            const isSelected = openPickerSlot === slotMeta.slot;
            const isBarefootSlot = slotMeta.slot === 'footwear' && composition.barefoot;
            const slotCount = getAssetsForSlot(slotMeta.slot, catalog, bodyType).length;
            const hasVisibleComponent = Boolean(activeAsset || isImplicitBuiltinShoe);

            return (
              <div
                key={slotMeta.slot}
                className={`rounded-lg border p-1.5 transition-colors flex flex-col gap-1 min-w-0 ${
                  isSelected
                    ? 'border-[#E5B454] bg-[#1C1A15]'
                    : hasVisibleComponent
                    ? 'border-[#33333D] bg-[#0E0E13]'
                    : 'border-[#22222A] bg-[#0B0B0D]'
                }`}
              >
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <span className="text-[9px] font-semibold uppercase tracking-wide text-[#E5B454] truncate">
                    {slotMeta.label}
                  </span>
                  <div className="flex items-center gap-0.5 shrink-0">
                    {onToggleSlotLock && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSlotLock(slotMeta.slot);
                        }}
                        title={isLocked ? `Buka kunci ${slotMeta.label}` : `Kunci ${slotMeta.label} saat acak ulang`}
                        className={`p-0.5 rounded cursor-pointer ${
                          isLocked ? 'text-[#E5B454]' : 'text-[#666560] hover:text-[#F4F3EF]'
                        }`}
                      >
                        {isLocked ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
                      </button>
                    )}
                    {slotMeta.slot !== 'full_outfit' && (hasVisibleComponent || isBarefootSlot) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveSlot(slotMeta.slot as Exclude<ClothingSlot, 'full_outfit'>);
                        }}
                        title={`Lepas ${slotMeta.label}`}
                        className="p-0.5 rounded text-[#8C8B86] hover:text-[#F87171] cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setOpenPickerSlot((cur) => (cur === slotMeta.slot ? null : slotMeta.slot))}
                  className="flex items-center gap-1.5 w-full text-left cursor-pointer min-w-0"
                >
                  <div className="w-9 h-9 rounded-md overflow-hidden border border-[#26262E] bg-[#16161D] shrink-0">
                    {activeAsset ? (
                      <LazyAssetThumbnail asset={activeAsset} bodyProfile={bodyProfile} compact />
                    ) : isImplicitBuiltinShoe ? (
                      <div className="w-full h-full flex items-center justify-center bg-[#2A1F26] text-[#F9C6D6]">
                        <Footprints className="w-4 h-4" />
                      </div>
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#666560]">
                        {slotMeta.slot === 'footwear' ? (
                          <Footprints className="w-4 h-4" />
                        ) : (
                          <Shirt className="w-3.5 h-3.5" />
                        )}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-medium text-[#F4F3EF] truncate leading-tight">
                      {isBarefootSlot
                        ? 'Tanpa Sepatu'
                        : activeAsset
                        ? activeAsset.name
                        : isImplicitBuiltinShoe
                        ? 'Sepatu Bawaan Lumi'
                        : slotMeta.emptyHint}
                    </div>
                    <div className="text-[9px] text-[#8C8B86] truncate">
                      {hasVisibleComponent ? 'Ganti' : slotCount > 0 ? `Pilih (${slotCount})` : 'Kosong'}
                    </div>
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 02 / SMART MIX & MATCH (Local Metadata Engine + NPC Integration)  */}
      {/* ================================================================= */}
      <div className="rounded-lg border border-[#26262E] bg-[#131318] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowSmartPanel((v) => !v)}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-[11px] font-semibold text-[#F4F3EF] hover:bg-[#191922] cursor-pointer"
        >
          <span className="flex items-center gap-1.5 truncate">
            <Sparkles className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
            Smart Mix &amp; Match (Otomatis)
          </span>
          {showSmartPanel ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
        </button>

        {showSmartPanel && (
          <div className="border-t border-[#26262E] p-2.5 space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              <div className="space-y-0.5">
                <label className="text-[9px] text-[#8C8B86]">Gaya Outfit</label>
                <select
                  aria-label="Gaya Smart Mix and Match"
                  value={smartStyle}
                  onChange={(e) => setSmartStyle(e.target.value as SmartMixMatchStyle)}
                  className="w-full rounded border border-[#26262E] bg-[#0B0B0D] px-1.5 py-1 text-[10px] text-[#F4F3EF]"
                >
                  {SMART_MIX_MATCH_STYLES.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-0.5">
                <label className="text-[9px] text-[#8C8B86]">Harmoni Warna</label>
                <select
                  aria-label="Warna Smart Mix and Match"
                  value={smartColor}
                  onChange={(e) => setSmartColor(e.target.value as SmartColorHarmony)}
                  className="w-full rounded border border-[#26262E] bg-[#0B0B0D] px-1.5 py-1 text-[10px] text-[#F4F3EF]"
                >
                  {SMART_COLOR_HARMONIES.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-0.5">
                <label className="text-[9px] text-[#8C8B86]">Role NPC</label>
                <select
                  aria-label="Role NPC Smart Mix"
                  value={smartRole}
                  onChange={(e) => setSmartRole(e.target.value as NpcRoleTag | 'any')}
                  className="w-full rounded border border-[#26262E] bg-[#0B0B0D] px-1.5 py-1 text-[10px] text-[#F4F3EF]"
                >
                  <option value="any">Semua Peran</option>
                  {NPC_ROLE_OPTIONS.map((r) => (
                    <option key={r.id} value={r.id}>{r.label}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-0.5">
                <label className="text-[9px] text-[#8C8B86]">Konteks / Kegiatan</label>
                <select
                  aria-label="Konteks Smart Mix"
                  value={smartContext}
                  onChange={(e) => setSmartContext(e.target.value as OutfitContextTag | 'any')}
                  className="w-full rounded border border-[#26262E] bg-[#0B0B0D] px-1.5 py-1 text-[10px] text-[#F4F3EF]"
                >
                  <option value="any">Semua Konteks</option>
                  {OUTFIT_CONTEXT_OPTIONS.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => handleRunSmartMix(false)}
                disabled={!onSmartMixMatch || busy}
                className="inline-flex items-center justify-center gap-1 rounded-md bg-[#E5B454] px-2 py-1.5 text-[10px] font-semibold text-[#0B0B0D] hover:bg-[#efbe60] cursor-pointer disabled:opacity-40"
              >
                <Shuffle className="w-3 h-3" />
                Buat Outfit Otomatis
              </button>
              <button
                type="button"
                onClick={() => handleRunSmartMix(true)}
                disabled={!onSmartMixMatch || busy}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-[#E5B454]/60 bg-[#0B0B0D] px-2 py-1.5 text-[10px] font-semibold text-[#E5B454] hover:bg-[#E5B454]/10 cursor-pointer disabled:opacity-40"
              >
                <Dices className="w-3 h-3" />
                Acak Ulang Outfit
              </button>
            </div>

            {canUndo && onUndoComposition && (
              <button
                type="button"
                onClick={onUndoComposition}
                className="w-full inline-flex items-center justify-center gap-1 rounded-md border border-[#26262E] bg-[#0B0B0D] px-2 py-1 text-[10px] text-[#C7C5BE] hover:border-[#E5B454]/50 cursor-pointer"
              >
                <Undo2 className="w-3 h-3" />
                Batalkan Perubahan Terakhir
              </button>
            )}

            <p className="text-[9px] text-[#8C8B86] leading-snug">
              Gunakan ikon gembok di kartu Slot Aktif untuk mengunci komponen agar tidak berubah saat diacak ulang. Tanpa API eksternal.
            </p>

            {smartStatusMsg && (
              <div
                className={`rounded border px-2 py-1.5 text-[10px] ${
                  smartStatusMsg.ok
                    ? 'border-[#34D399]/40 bg-[#34D399]/10 text-[#A7F3D0]'
                    : 'border-[#FBBF24]/50 bg-[#FBBF24]/10 text-[#FDE68A]'
                }`}
              >
                {smartStatusMsg.text}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* 03 / SMART AUTO OUTFIT FIT V2 (Collapsible)                       */}
      {/* ================================================================= */}
      <div className="rounded-lg border border-[#26262E] bg-[#131318] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowFitPanel((v) => !v)}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-[11px] font-semibold text-[#F4F3EF] hover:bg-[#191922] cursor-pointer"
        >
          <span className="flex items-center gap-1.5 truncate">
            <Sliders className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
            Smart Auto Outfit Fit V2
          </span>
          {showFitPanel ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
        </button>

        {showFitPanel && (
          <div className="border-t border-[#26262E] p-2.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="text-[#C7C5BE] truncate">
                Aset: <strong className="text-[#F4F3EF]">{editableAsset?.name ?? editableAssetId}</strong>
              </span>
              {activeFitV2.approved && (
                <span className="text-[#34D399] font-semibold shrink-0 flex items-center gap-0.5">
                  <Lock className="w-2.5 h-2.5" /> Disetujui
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1">
              {(['regular', 'loose', 'oversized'] as FitMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => updateFit({ fitMode: mode })}
                  className={`rounded border px-1.5 py-1 text-[10px] font-semibold cursor-pointer ${
                    activeFitV2.fitMode === mode
                      ? 'border-[#E5B454] bg-[#E5B454] text-[#0B0B0D]'
                      : 'border-[#26262E] bg-[#0B0B0D] text-[#C7C5BE]'
                  }`}
                >
                  {FIT_MODE_OFFSETS[mode].label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <CompactSlider label="Pos X" value={activeFitV2.positionX} min={-0.18} max={0.18} step={0.005} format={(v) => v.toFixed(3)} onChange={(v) => updateFit({ positionX: v })} />
              <CompactSlider label="Pos Y" value={activeFitV2.positionY} min={-0.18} max={0.18} step={0.005} format={(v) => v.toFixed(3)} onChange={(v) => updateFit({ positionY: v })} />
              <CompactSlider label="Pos Z" value={activeFitV2.positionZ} min={-0.18} max={0.18} step={0.005} format={(v) => v.toFixed(3)} onChange={(v) => updateFit({ positionZ: v })} />
              <CompactSlider label="Rot X" value={activeFitV2.rotationX} min={-25} max={25} step={1} format={(v) => `${v}°`} onChange={(v) => updateFit({ rotationX: v })} />
              <CompactSlider label="Rot Y" value={activeFitV2.rotationY} min={-25} max={25} step={1} format={(v) => `${v}°`} onChange={(v) => updateFit({ rotationY: v })} />
              <CompactSlider label="Rot Z" value={activeFitV2.rotationZ} min={-25} max={25} step={1} format={(v) => `${v}°`} onChange={(v) => updateFit({ rotationZ: v })} />
              <CompactSlider label="Scale X" value={activeFitV2.scaleX} min={0.85} max={1.18} step={0.01} format={(v) => `${v.toFixed(2)}x`} onChange={(v) => updateFit({ scaleX: v })} />
              <CompactSlider label="Scale Y" value={activeFitV2.scaleY} min={0.85} max={1.18} step={0.01} format={(v) => `${v.toFixed(2)}x`} onChange={(v) => updateFit({ scaleY: v })} />
              <CompactSlider label="Scale Z" value={activeFitV2.scaleZ} min={0.85} max={1.18} step={0.01} format={(v) => `${v.toFixed(2)}x`} onChange={(v) => updateFit({ scaleZ: v })} />
              <CompactSlider label="Sleeve Length" value={activeFitV2.sleeveLength} min={0.88} max={1.16} step={0.01} format={(v) => `${v.toFixed(2)}x`} onChange={(v) => updateFit({ sleeveLength: v })} />
              <CompactSlider label="Torso Length" value={activeFitV2.torsoLength} min={0.88} max={1.14} step={0.01} format={(v) => `${v.toFixed(2)}x`} onChange={(v) => updateFit({ torsoLength: v })} />
              <CompactSlider label="Waist Fit" value={activeFitV2.waistFit} min={0.88} max={1.18} step={0.01} format={(v) => `${v.toFixed(2)}x`} onChange={(v) => updateFit({ waistFit: v })} />
              <CompactSlider label="Leg Length" value={activeFitV2.legLength} min={0.88} max={1.14} step={0.01} format={(v) => `${v.toFixed(2)}x`} onChange={(v) => updateFit({ legLength: v })} />
              <CompactSlider label="Clearance" value={activeFitV2.clearance} min={0} max={0.06} step={0.002} format={(v) => v.toFixed(3)} onChange={(v) => updateFit({ clearance: v })} />
            </div>

            <div className="text-[9px] text-[#666560]">
              Key: <span className="text-[#8C8B86]">{makeSmartFitV2Key(editableAssetId, bodyType)}</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => updateFit({ approved: !activeFitV2.approved, autoFitted: true })}
                className={`inline-flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-[10px] font-semibold cursor-pointer ${
                  activeFitV2.approved
                    ? 'border-[#34D399]/60 bg-[#34D399]/15 text-[#A7F3D0]'
                    : 'border-[#E5B454] bg-[#E5B454] text-[#0B0B0D]'
                }`}
              >
                {activeFitV2.approved ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                {activeFitV2.approved ? 'Buka Kunci Fit' : 'Setujui & Kunci Fit'}
              </button>
              <button
                type="button"
                onClick={() => onResetSmartFitV2(editableAssetId, bodyType)}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-[#26262E] bg-[#0B0B0D] px-2 py-1.5 text-[10px] text-[#C7C5BE] hover:text-[#F4F3EF] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Fit
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* 04 / WARNA & MATERIAL (Non-destructive, Collapsible)              */}
      {/* ================================================================= */}
      <div className="rounded-lg border border-[#26262E] bg-[#131318] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowMatPanel((v) => !v)}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-[11px] font-semibold text-[#F4F3EF] hover:bg-[#191922] cursor-pointer"
        >
          <span className="flex items-center gap-1.5 truncate">
            <Palette className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
            Warna &amp; Material
          </span>
          {showMatPanel ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
        </button>

        {showMatPanel && (
          <div className="border-t border-[#26262E] p-2.5 space-y-2.5">
            <p className="text-[10px] text-[#8C8B86]">
              Non-destruktif untuk karakter ini saja. Motif, jahitan, kancing &amp; aset asli tetap utuh.
            </p>
            <div className="grid grid-cols-3 gap-2">
              <label className="space-y-1 text-[10px] text-[#C7C5BE]">
                <span className="block truncate">Utama</span>
                <input
                  type="color"
                  value={activeMaterialOverride.primaryColor ?? editableAsset?.primaryColor ?? '#8c8b86'}
                  onChange={(e) => updateMat({ primaryColor: e.target.value })}
                  className="w-full h-7 rounded border border-[#26262E] bg-[#0B0B0D] cursor-pointer"
                />
              </label>
              <label className="space-y-1 text-[10px] text-[#C7C5BE]">
                <span className="block truncate">Sekunder</span>
                <input
                  type="color"
                  value={activeMaterialOverride.secondaryColor ?? editableAsset?.secondaryColor ?? '#26262e'}
                  onChange={(e) => updateMat({ secondaryColor: e.target.value })}
                  className="w-full h-7 rounded border border-[#26262E] bg-[#0B0B0D] cursor-pointer"
                />
              </label>
              <label className="space-y-1 text-[10px] text-[#C7C5BE]">
                <span className="block truncate">Aksen</span>
                <input
                  type="color"
                  value={activeMaterialOverride.accentColor ?? editableAsset?.accentColor ?? '#e5b454'}
                  onChange={(e) => updateMat({ accentColor: e.target.value })}
                  className="w-full h-7 rounded border border-[#26262E] bg-[#0B0B0D] cursor-pointer"
                />
              </label>
            </div>

            <div className="space-y-2">
              <CompactSlider
                label="Roughness"
                value={activeMaterialOverride.roughness ?? 0.8}
                min={0}
                max={1}
                step={0.02}
                format={(v) => v.toFixed(2)}
                onChange={(v) => updateMat({ roughness: v })}
              />
              <CompactSlider
                label="Metalness"
                value={activeMaterialOverride.metalness ?? 0.05}
                min={0}
                max={1}
                step={0.02}
                format={(v) => v.toFixed(2)}
                onChange={(v) => updateMat({ metalness: v })}
              />
              <CompactSlider
                label="Texture Visibility"
                value={activeMaterialOverride.textureVisibility}
                min={0}
                max={1}
                step={0.02}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => updateMat({ textureVisibility: v })}
              />
            </div>

            <button
              type="button"
              onClick={() => onResetMaterialOverride(editableAssetId)}
              disabled={!isMaterialOverrideModified(activeMaterialOverride)}
              className="w-full inline-flex items-center justify-center gap-1 rounded-md border border-[#26262E] bg-[#0B0B0D] px-2 py-1.5 text-[10px] text-[#C7C5BE] hover:text-[#F4F3EF] cursor-pointer disabled:opacity-40"
            >
              <RotateCcw className="w-3 h-3" />
              Reset Original Color
            </button>
          </div>
        )}
      </div>

      {/* ================================================================= */}
      {/* 05 / KATALOG UTAMA & MANAJEMEN KOLEKSI (Collapsible for speed!)   */}
      {/* ================================================================= */}
      <div className="rounded-lg border border-[#26262E] bg-[#131318] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowMainCatalog((v) => !v)}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-[11px] font-semibold text-[#F4F3EF] hover:bg-[#191922] cursor-pointer"
        >
          <span className="flex items-center gap-1.5 truncate">
            <Layers className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
            Katalog Utama &amp; Manajemen ({catalog.length})
          </span>
          {showMainCatalog ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
        </button>

        {showMainCatalog && (
          <div className="border-t border-[#26262E] p-2.5 space-y-2.5">
            {/* Import Row */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => glbInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#E5B454]/60 bg-[#E5B454] px-2 py-1.5 text-[10px] font-semibold text-[#0B0B0D] cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3 h-3" />
                Impor GLB / GLTF
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => zipInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#26262E] bg-[#0B0B0D] px-2 py-1.5 text-[10px] font-semibold text-[#F4F3EF] hover:border-[#E5B454]/60 cursor-pointer disabled:opacity-50"
              >
                <Upload className="w-3 h-3" />
                Impor Paket ZIP
              </button>
              <input
                ref={glbInputRef}
                type="file"
                multiple
                accept=".glb,.gltf,.bin,.png,.jpg,.jpeg,.webp"
                className="hidden"
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  if (files.length > 0) onImportFiles(files);
                  e.target.value = '';
                }}
              />
              <input
                ref={zipInputRef}
                type="file"
                accept=".zip"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onImportZip(file);
                  e.target.value = '';
                }}
              />
            </div>

            {/* Search + Category */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-[#8C8B86] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari nama, motif, profesi, konteks..."
                    className="w-full rounded-lg border border-[#26262E] bg-[#0B0B0D] pl-7 pr-2 py-1.5 text-[11px] text-[#F4F3EF] placeholder:text-[#666560] focus:outline-none focus:border-[#E5B454]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setFavoritesOnly((v) => !v)}
                  title="Hanya favorit"
                  className={`p-1.5 rounded-lg border cursor-pointer shrink-0 ${
                    favoritesOnly
                      ? 'border-[#E5B454] bg-[#E5B454]/20 text-[#E5B454]'
                      : 'border-[#26262E] bg-[#0B0B0D] text-[#8C8B86] hover:text-[#F4F3EF]'
                  }`}
                >
                  <Heart className="w-3.5 h-3.5" fill={favoritesOnly ? 'currentColor' : 'none'} />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5 min-w-0">
                <select
                  aria-label="Kategori pakaian"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ClothingLibraryCategory | 'all')}
                  className="w-full min-w-0 rounded-lg border border-[#26262E] bg-[#0B0B0D] px-2 py-1.5 text-[11px] text-[#F4F3EF] focus:outline-none focus:border-[#E5B454]"
                >
                  <option value="all">Semua Kategori ({categoryCounts.all})</option>
                  {CLOTHING_LIBRARY_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label} ({categoryCounts[c.id] ?? 0})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  className="inline-flex items-center justify-between gap-1 rounded-lg border border-[#26262E] bg-[#0B0B0D] px-2 py-1.5 text-[11px] text-[#F4F3EF] hover:border-[#E5B454]/60 cursor-pointer"
                >
                  <span className="truncate">Filter Lanjut</span>
                  {showFilters ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
                </button>
              </div>
            </div>

            {showFilters && (
              <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#26262E] bg-[#0B0B0D] p-2">
                <select aria-label="Filter jenis kelamin" value={gender} onChange={(e) => setGender(e.target.value as GenderTag | 'all')} className="w-full rounded border border-[#26262E] bg-[#131318] px-1.5 py-1 text-[10px] text-[#F4F3EF]">
                  <option value="all">Gender: Semua</option>
                  {(['male', 'female', 'neutral'] as GenderTag[]).map((g) => (
                    <option key={g} value={g}>{GENDER_LABELS[g]}</option>
                  ))}
                </select>
                <select aria-label="Filter usia" value={ageGroup} onChange={(e) => setAgeGroup(e.target.value as AgeGroupTag | 'all')} className="w-full rounded border border-[#26262E] bg-[#131318] px-1.5 py-1 text-[10px] text-[#F4F3EF]">
                  <option value="all">Usia: Semua</option>
                  {(['child', 'teen', 'adult', 'elder'] as AgeGroupTag[]).map((a) => (
                    <option key={a} value={a}>{AGE_GROUP_LABELS[a]}</option>
                  ))}
                </select>
                <select aria-label="Filter tipe tubuh" value={filterBodyType} onChange={(e) => setFilterBodyType(e.target.value as CharacterTypeId | 'all')} className="w-full rounded border border-[#26262E] bg-[#131318] px-1.5 py-1 text-[10px] text-[#F4F3EF] col-span-2">
                  <option value="all">Tipe Tubuh: Semua (9 tipe)</option>
                  {CHARACTER_TYPE_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>{t.label}</option>
                  ))}
                </select>
                <select aria-label="Filter profesi" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as NpcRoleTag | 'all')} className="w-full rounded border border-[#26262E] bg-[#131318] px-1.5 py-1 text-[10px] text-[#F4F3EF]">
                  <option value="all">Role: Semua</option>
                  {NPC_ROLE_OPTIONS.map((r) => (
                    <option key={r.id} value={r.id}>{r.label}</option>
                  ))}
                </select>
                <select aria-label="Filter konteks" value={contextFilter} onChange={(e) => setContextFilter(e.target.value as OutfitContextTag | 'all')} className="w-full rounded border border-[#26262E] bg-[#131318] px-1.5 py-1 text-[10px] text-[#F4F3EF]">
                  <option value="all">Konteks: Semua</option>
                  {OUTFIT_CONTEXT_OPTIONS.map((c) => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
                <select aria-label="Filter formalitas" value={formalityFilter} onChange={(e) => setFormalityFilter(e.target.value as FormalityTag | 'all')} className="w-full rounded border border-[#26262E] bg-[#131318] px-1.5 py-1 text-[10px] text-[#F4F3EF] col-span-2">
                  <option value="all">Formalitas: Semua</option>
                  {FORMALITY_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="text-[10px] text-[#8C8B86]">
              Menampilkan {filteredCatalog.length} dari {catalog.length} aset
            </div>

            {filteredCatalog.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#26262E] bg-[#0B0B0D] p-4 text-center space-y-1">
                <p className="text-[11px] font-semibold text-[#F4F3EF]">missing_asset</p>
                <p className="text-[10px] text-[#8C8B86]">Tidak ada aset pakaian pada kategori atau filter ini.</p>
              </div>
            ) : (
              <div
                onScroll={handleCatalogScroll}
                className="grid grid-cols-2 gap-2 max-h-80 overflow-y-auto overscroll-contain pr-0.5"
              >
                {filteredCatalog.map((asset) => {
                  const compatible = isAssetCompatibleWithBodyType(asset, bodyType);
                  const active = isAssetActive(asset);
                  const isFav = favoriteIds.has(asset.id);
                  const isRenaming = renamingId === asset.id;
                  const isConfirmDelete = confirmDeleteId === asset.id;
                  return (
                    <div
                      key={asset.id}
                      className={`rounded-lg border overflow-hidden flex flex-col min-w-0 ${
                        active
                          ? 'border-[#E5B454] bg-[#1B1A16]'
                          : 'border-[#26262E] bg-[#0B0B0D]'
                      }`}
                    >
                      <div className="relative aspect-square w-full overflow-hidden bg-[#16161D]">
                        <LazyAssetThumbnail asset={asset} bodyProfile={bodyProfile} />
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(asset.id)}
                          title={isFav ? 'Hapus dari favorit' : 'Tambah favorit'}
                          className={`absolute top-1.5 right-1.5 rounded-full p-1 cursor-pointer ${
                            isFav ? 'bg-[#0B0B0D]/80 text-[#E5B454]' : 'bg-[#0B0B0D]/60 text-[#C7C5BE]'
                          }`}
                        >
                          <Heart className="w-3 h-3" fill={isFav ? 'currentColor' : 'none'} />
                        </button>
                        <span className="absolute bottom-1 left-1 rounded bg-[#0B0B0D]/80 px-1.5 py-0.5 text-[9px] text-[#F4F3EF]">
                          {asset.source === 'builtin'
                            ? 'Bawaan'
                            : asset.source === 'saved_preset'
                            ? 'Preset'
                            : asset.source === 'imported'
                            ? 'Impor'
                            : 'Kustom'}
                        </span>
                      </div>

                      <div className="p-2 space-y-1.5 flex-1 flex flex-col min-w-0">
                        {isRenaming ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="text"
                              value={renameDraft}
                              onChange={(e) => setRenameDraft(e.target.value)}
                              className="w-full min-w-0 rounded border border-[#E5B454] bg-[#131318] px-1 py-0.5 text-[10px] text-[#F4F3EF]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (renameDraft.trim()) onRenameAsset(asset, renameDraft.trim());
                                setRenamingId(null);
                              }}
                              className="p-0.5 text-[#34D399] cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="min-w-0">
                            <div className="text-[11px] font-semibold text-[#F4F3EF] truncate">
                              {asset.name}
                            </div>
                            <div className="flex items-center gap-1 text-[9px] text-[#8C8B86] truncate">
                              <span
                                className="inline-block w-2 h-2 rounded-full border border-white/20 shrink-0"
                                style={{ backgroundColor: asset.primaryColor }}
                              />
                              <span className="truncate">
                                {asset.subcategory} · L{asset.layeringPriority}
                              </span>
                            </div>
                          </div>
                        )}

                        {!compatible && (
                          <div className="rounded bg-[#F87171]/15 px-1.5 py-0.5 text-[9px] text-[#FCA5A5] truncate">
                            Tidak cocok: {bodyLabel}
                          </div>
                        )}

                        <div className="mt-auto space-y-1">
                          <button
                            type="button"
                            disabled={!compatible || busy}
                            onClick={() => {
                              onApplyAsset(asset);
                              setSelectedFitAssetId(asset.id);
                            }}
                            className={`w-full rounded px-2 py-1 text-[10px] font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                              active
                                ? 'bg-[#34D399]/20 text-[#A7F3D0] border border-[#34D399]/40'
                                : 'bg-[#E5B454] text-[#0B0B0D]'
                            }`}
                          >
                            {active ? 'Terpasang' : 'Pasang'}
                          </button>

                          <div className="flex items-center justify-between gap-1 pt-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedFitAssetId(asset.id);
                                setShowFitPanel(true);
                              }}
                              title="Fitting V2"
                              className="p-1 text-[#8C8B86] hover:text-[#E5B454] cursor-pointer"
                            >
                              <Sliders className="w-3 h-3" />
                            </button>
                            {!asset.locked && (
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingId(asset.id);
                                  setRenameDraft(asset.name);
                                }}
                                title="Ubah nama"
                                className="p-1 text-[#8C8B86] hover:text-[#F4F3EF] cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDuplicateAsset(asset)}
                              title="Duplikat"
                              className="p-1 text-[#8C8B86] hover:text-[#F4F3EF] cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onExportAssetZip(asset)}
                              title="Export Clothing Package ZIP V2"
                              className="p-1 text-[#8C8B86] hover:text-[#E5B454] cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                            </button>
                            {asset.locked ? (
                              <span title="Aset bawaan permanen dilindungi" className="p-1 text-[#E5B454]/60">
                                <Lock className="w-3 h-3" />
                              </span>
                            ) : isConfirmDelete ? (
                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteAsset(asset);
                                    setConfirmDeleteId(null);
                                  }}
                                  className="rounded bg-[#F87171] px-1 py-0.5 text-[9px] font-semibold text-[#0B0B0D] cursor-pointer"
                                >
                                  Hapus
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="p-0.5 text-[#8C8B86] cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(asset.id)}
                                title="Hapus"
                                className="p-1 text-[#8C8B86] hover:text-[#F87171] cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* NPC Role & Context Resolver */}
            <div className="rounded-lg border border-[#26262E] bg-[#0B0B0D] overflow-hidden">
              <button
                type="button"
                onClick={() => setShowRoleResolver((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-2.5 py-2 text-[10px] font-semibold text-[#F4F3EF] cursor-pointer"
              >
                <span className="truncate">Cek Role &amp; Konteks NPC (Fondasi P2.4)</span>
                {showRoleResolver ? <ChevronUp className="w-3 h-3 shrink-0" /> : <ChevronDown className="w-3 h-3 shrink-0" />}
              </button>
              {showRoleResolver && (
                <div className="border-t border-[#26262E] p-2 space-y-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <select aria-label="Role NPC" value={resolverRole} onChange={(e) => setResolverRole(e.target.value as NpcRoleTag)} className="w-full rounded border border-[#26262E] bg-[#131318] px-1.5 py-1 text-[10px] text-[#F4F3EF]">
                      {NPC_ROLE_OPTIONS.map((r) => (
                        <option key={r.id} value={r.id}>{r.label}</option>
                      ))}
                    </select>
                    <select aria-label="Konteks outfit" value={resolverContext} onChange={(e) => setResolverContext(e.target.value as OutfitContextTag)} className="w-full rounded border border-[#26262E] bg-[#131318] px-1.5 py-1 text-[10px] text-[#F4F3EF]">
                      {OUTFIT_CONTEXT_OPTIONS.map((c) => (
                        <option key={c.id} value={c.id}>{c.label}</option>
                      ))}
                    </select>
                  </div>
                  {roleResolution.status === 'missing_asset' ? (
                    <div className="rounded border border-[#FBBF24]/40 bg-[#FBBF24]/10 px-2 py-1.5 text-[10px] text-[#FDE68A]">
                      <strong>missing_asset:</strong> {roleResolution.missingReason}
                    </div>
                  ) : (
                    <div className="rounded border border-[#34D399]/40 bg-[#34D399]/10 px-2 py-1.5 text-[10px] text-[#A7F3D0]">
                      Ditemukan {roleResolution.assets.length} aset cocok untuk role &amp; konteks ini.
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
