import { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookmarkCheck,
  Check,
  Lock,
  Plus,
  Sparkles,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import type { CharacterPreset } from './HairCustomizerPanel';
import {
  CHARACTER_TYPE_OPTIONS,
  DEFAULT_SKIN_COLOR,
  SKIN_COLOR_SWATCHES,
  type CharacterTypeId,
  sanitizeBodyProfile,
  sanitizeSkinColor,
} from '../studio/bodyProfile';
import { CLOTHING_LIBRARY, sanitizeOutfitFitting } from '../studio/clothingEngine';
import type { StoredGlbHairRecord } from '../studio/externalHairStorage';
import { EYE_DESIGN_OPTIONS } from '../studio/faceEngine';
import { sanitizeExternalAccessoryConfig } from '../studio/gltfAccessoryLoader';
import { HEAD_SHAPE_PRESETS, type HeadShapeId } from '../studio/headEngine';
import type { ImportedCharacterPackageResult } from '../studio/characterProfileBundle';
import { importCharacterPackageFile } from '../studio/characterProfileBundle';
import type {
  EpisodeCastMember,
  StoryboardDraftState,
} from '../types/productionLayout';
import type {
  StoryboardResolutionContext,
  StructuredCastInput,
} from '../studio/episodeCastIntegration';
import {
  canonicalizeRequestedSourceId,
  resolveLibraryCastInput,
  resolveNpcCastInput,
} from '../studio/episodeCastIntegration';

interface AddEpisodeCastModalProps {
  open: boolean;
  onClose: () => void;
  presets: CharacterPreset[];
  availableHairs: StoredGlbHairRecord[];
  currentDraft: StoryboardDraftState;
  resolutionCtx: StoryboardResolutionContext;
  onAddCastMember: (member: EpisodeCastMember, importedBinaries?: ImportedCharacterPackageResult) => void;
}

const SKIN_BTN_CLASS: Record<string, string> = {
  '#f4cab1': 'bg-[#f4cab1]',
  '#fae0cf': 'bg-[#fae0cf]',
  '#ecc0a3': 'bg-[#ecc0a3]',
  '#dda683': 'bg-[#dda683]',
  '#c68963': 'bg-[#c68963]',
  '#9e6747': 'bg-[#9e6747]',
  '#6f4631': 'bg-[#6f4631]',
  '#f1dbd2': 'bg-[#f1dbd2]',
};

export function AddEpisodeCastModal({
  open,
  onClose,
  presets,
  availableHairs,
  currentDraft,
  resolutionCtx,
  onAddCastMember,
}: AddEpisodeCastModalProps) {
  const [tab, setTab] = useState<'library' | 'npc' | 'import'>('library');
  const [npcName, setNpcName] = useState('');
  const [npcRole, setNpcRole] = useState('NPC');
  const [npcType, setNpcType] = useState<CharacterTypeId>('female_standard');
  const [npcHead, setNpcHead] = useState<HeadShapeId>(HEAD_SHAPE_PRESETS[0]?.id ?? 'soft_oval');
  const [npcFace, setNpcFace] = useState(EYE_DESIGN_OPTIONS[0]?.id ?? 'original_lumi');
  const [npcOutfit, setNpcOutfit] = useState(CLOTHING_LIBRARY[0]?.id ?? 'lumi_pastel_default');
  const [npcSkin, setNpcSkin] = useState(DEFAULT_SKIN_COLOR);
  const [npcHairId, setNpcHairId] = useState('');
  const [busyImport, setBusyImport] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const existingSourceIds = new Set(
    currentDraft.cast.map((m) => m.sourceCharacterId).filter((x): x is string => Boolean(x))
  );

  const handleAddFromLibrary = (preset: CharacterPreset) => {
    if (existingSourceIds.has(preset.id)) {
      setErrorMsg(`Karakter "${preset.name}" sudah ada pada daftar Pemeran Episode ini.`);
      return;
    }
    const input: StructuredCastInput = {
      name: preset.name,
      role: 'Pendukung',
      kind: 'library',
      sourceCharacterId: preset.id,
    };
    const resolved = resolveLibraryCastInput(
      input,
      currentDraft.episodeId,
      currentDraft.draftId,
      resolutionCtx
    );
    onAddCastMember(resolved);
    onClose();
  };

  const handleCreateNpc = () => {
    const clean = npcName.trim();
    if (!clean) {
      setErrorMsg('Masukkan nama NPC terlebih dahulu.');
      return;
    }
    const input: StructuredCastInput = {
      castId: `cast_npc_${Date.now().toString(36)}`,
      name: clean,
      role: npcRole.trim() || 'NPC',
      kind: 'npc',
      characterType: npcType,
      headShape: npcHead,
      faceStyle: npcFace,
      outfitStyle: npcOutfit,
      skinColor: sanitizeSkinColor(npcSkin, DEFAULT_SKIN_COLOR),
      hairId: npcHairId || null,
    };
    const resolved = resolveNpcCastInput(
      input,
      currentDraft.episodeId,
      currentDraft.draftId,
      resolutionCtx
    );
    onAddCastMember(resolved);
    setNpcName('');
    onClose();
  };

  const handleImportPackage = async (file: File) => {
    setBusyImport(true);
    setErrorMsg(null);
    try {
      const pkg = await importCharacterPackageFile(file);
      const canonicalId = canonicalizeRequestedSourceId(pkg.snapshot.activePresetId);
      const isExistingSource = canonicalId ? existingSourceIds.has(canonicalId) : false;
      if (isExistingSource) {
        setErrorMsg(
          `Paket "${pkg.profileName}" merujuk ID karakter yang sudah ada di episode ini (${canonicalId}).`
        );
        return;
      }
      const nextHairRecord = pkg.glbRecord;
      const hairMissing = Boolean(
        pkg.snapshot.externalConfig.enabled &&
          pkg.snapshot.externalConfig.activeId &&
          !nextHairRecord
      );
      const member: EpisodeCastMember = {
        episodeId: currentDraft.episodeId,
        draftId: currentDraft.draftId,
        castId: `cast_import_${Date.now().toString(36)}`,
        name: pkg.profileName || 'Karakter Impor',
        role: 'Impor Paket P0',
        kind: 'npc',
        sourceCharacterId: null,
        sourceCharacterName: null,
        sourceLocked: false,
        sourceVersion: pkg.storageVersion ?? 1,
        snapshotConfig: {
          characterType: pkg.characterType,
          bodyProfile: sanitizeBodyProfile(pkg.snapshot.bodyProfile),
          bodyScale: pkg.snapshot.bodyScale,
          skinColor: pkg.snapshot.skinColor,
          head: pkg.snapshot.head,
          faceStyle: pkg.snapshot.faceStyle,
          eyeConfig: pkg.snapshot.eyeConfig,
          gaze: pkg.snapshot.gaze,
          autoBlink: pkg.snapshot.autoBlink,
          expression: pkg.snapshot.expression,
          expressionIntensity: pkg.snapshot.expressionIntensity ?? 1,
          outfitStyle: pkg.snapshot.outfitStyle,
          outfitFitting: sanitizeOutfitFitting(pkg.snapshot.outfitFitting),
          outfitFittingMap: pkg.snapshot.outfitFittingMap ?? {},
          customOutfitFitMap: pkg.snapshot.customOutfitFitMap ?? {},
          accessories: pkg.snapshot.accessories,
          externalConfig: pkg.snapshot.externalConfig,
          externalAccessoryConfig: sanitizeExternalAccessoryConfig(pkg.snapshot.externalAccessoryConfig),
          motionMode: pkg.snapshot.motionMode,
        },
        assetRefs: {
          hairAssetId: nextHairRecord?.id ?? pkg.snapshot.externalConfig.activeId ?? null,
          hairName: nextHairRecord?.name ?? pkg.snapshot.externalConfig.fileName ?? null,
          hairFileName: nextHairRecord?.fileName ?? pkg.snapshot.externalConfig.fileName ?? null,
          hairAssetUrl: nextHairRecord?.assetUrl ?? null,
          clothingAssetId: pkg.clothingRecord?.assetId ?? null,
          clothingFileName: pkg.clothingRecord?.fileName ?? null,
          clothingAssetUrl: null,
          accessoryAssetId: pkg.accessoryRecord?.id ?? null,
          accessoryFileName: pkg.accessoryRecord?.fileName ?? null,
          accessoryAssetUrl: pkg.accessoryRecord?.assetUrl ?? null,
        },
        baselineSnapshot: {
          name: pkg.profileName || 'Karakter Impor',
          role: 'Impor Paket P0',
          kind: 'npc',
          sourceCharacterId: null,
          snapshotConfig: {
            characterType: pkg.characterType,
            bodyProfile: sanitizeBodyProfile(pkg.snapshot.bodyProfile),
            bodyScale: pkg.snapshot.bodyScale,
            skinColor: pkg.snapshot.skinColor,
            head: pkg.snapshot.head,
            faceStyle: pkg.snapshot.faceStyle,
            eyeConfig: pkg.snapshot.eyeConfig,
            gaze: pkg.snapshot.gaze,
            autoBlink: pkg.snapshot.autoBlink,
            expression: pkg.snapshot.expression,
            expressionIntensity: pkg.snapshot.expressionIntensity ?? 1,
            outfitStyle: pkg.snapshot.outfitStyle,
            outfitFitting: sanitizeOutfitFitting(pkg.snapshot.outfitFitting),
            outfitFittingMap: pkg.snapshot.outfitFittingMap ?? {},
            customOutfitFitMap: pkg.snapshot.customOutfitFitMap ?? {},
            accessories: pkg.snapshot.accessories,
            externalConfig: pkg.snapshot.externalConfig,
            externalAccessoryConfig: sanitizeExternalAccessoryConfig(pkg.snapshot.externalAccessoryConfig),
            motionMode: pkg.snapshot.motionMode,
          },
          assetRefs: {
            hairAssetId: nextHairRecord?.id ?? pkg.snapshot.externalConfig.activeId ?? null,
            hairName: nextHairRecord?.name ?? pkg.snapshot.externalConfig.fileName ?? null,
            hairFileName: nextHairRecord?.fileName ?? pkg.snapshot.externalConfig.fileName ?? null,
            hairAssetUrl: nextHairRecord?.assetUrl ?? null,
            clothingAssetId: pkg.clothingRecord?.assetId ?? null,
            clothingFileName: pkg.clothingRecord?.fileName ?? null,
            clothingAssetUrl: null,
            accessoryAssetId: pkg.accessoryRecord?.id ?? null,
            accessoryFileName: pkg.accessoryRecord?.fileName ?? null,
            accessoryAssetUrl: pkg.accessoryRecord?.assetUrl ?? null,
          },
        },
        localOverride: false,
        validationStatus: hairMissing ? 'missing_asset' : 'valid',
        validationMessage: hairMissing
          ? 'File paket tidak menyertakan biner rambut GLB yang dirujuk.'
          : null,
        conflictDetails: null,
        thumbnail: pkg.thumbnail || '',
        shotRefs: [],
      };
      onAddCastMember(member, pkg);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal mengimpor paket karakter .zip / .json.'
      );
    } finally {
      setBusyImport(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-cast-title"
        className="w-full max-w-lg max-h-[90dvh] flex flex-col rounded-xl bg-[#131318] border border-[#26262E] text-[#F4F3EF] shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#26262E] bg-[#0B0B0D] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <UserPlus className="w-4 h-4 text-[#E5B454] shrink-0" />
            <h2 id="add-cast-title" className="font-display text-base font-semibold text-[#F8F7F4] truncate">
              Tambah Pemeran Episode
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog tambah pemeran"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 border-b border-[#26262E] bg-[#0B0B0D] flex items-center gap-2 overflow-x-auto shrink-0">
          {(
            [
              { id: 'library', label: 'Dari Library' },
              { id: 'npc', label: 'NPC Episode Baru' },
              { id: 'import', label: 'Impor .zip / .json' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setErrorMsg(null);
              }}
              className={`min-h-[40px] px-3 text-xs font-semibold border-b-2 whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'border-[#E5B454] text-[#E5B454]'
                  : 'border-transparent text-[#8C8B86] hover:text-[#F4F3EF]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-[#F87171]/45 bg-red-500/15 px-3 py-2 text-[#F87171] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {tab === 'library' && (
            <div className="space-y-2">
              {presets.map((p) => {
                const already = existingSourceIds.has(p.id);
                return (
                  <div
                    key={p.id}
                    className="rounded-lg border border-[#26262E] bg-[#0E0E13] p-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-lg border border-[#26262E] bg-[#131318] overflow-hidden shrink-0 flex items-center justify-center font-display font-semibold text-[#E5B454]">
                        {p.thumbnail ? (
                          <img
                            src={p.thumbnail}
                            alt={p.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          p.name.slice(0, 1).toUpperCase()
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-[#F8F7F4] truncate flex items-center gap-1.5">
                          <span className="truncate">{p.name}</span>
                          {p.locked && <Lock className="w-3 h-3 text-[#E5B454] shrink-0" />}
                        </div>
                        <div className="text-[11px] font-mono text-[#8C8B86] truncate">
                          {p.id}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={already}
                      onClick={() => handleAddFromLibrary(p)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
                        already
                          ? 'bg-[#26262E] text-[#8C8B86] cursor-not-allowed'
                          : 'bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] cursor-pointer'
                      }`}
                    >
                      {already ? 'Di Episode' : 'Tambahkan'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'npc' && (
            <div className="space-y-3">
              <p className="text-[11px] text-[#8C8B86]">
                NPC baru hanya ditambahkan ke draft episode ini dan tidak otomatis masuk ke Character Library.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="new-npc-name" className="block font-semibold text-[#F8F7F4]">
                    Nama NPC
                  </label>
                  <input
                    id="new-npc-name"
                    type="text"
                    value={npcName}
                    onChange={(e) => setNpcName(e.target.value)}
                    placeholder="Contoh: Petugas Stasiun"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="new-npc-role" className="block font-semibold text-[#F8F7F4]">
                    Peran
                  </label>
                  <input
                    id="new-npc-role"
                    type="text"
                    value={npcRole}
                    onChange={(e) => setNpcRole(e.target.value)}
                    placeholder="NPC / Figuran"
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="new-npc-type" className="block font-semibold text-[#F8F7F4]">
                    Tipe Tubuh (P0)
                  </label>
                  <select
                    id="new-npc-type"
                    value={npcType}
                    onChange={(e) => setNpcType(e.target.value as CharacterTypeId)}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                  >
                    {CHARACTER_TYPE_OPTIONS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="new-npc-outfit" className="block font-semibold text-[#F8F7F4]">
                    Pakaian P0
                  </label>
                  <select
                    id="new-npc-outfit"
                    value={npcOutfit}
                    onChange={(e) => setNpcOutfit(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                  >
                    {CLOTHING_LIBRARY.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="new-npc-head" className="block font-semibold text-[#F8F7F4]">
                    Bentuk Kepala
                  </label>
                  <select
                    id="new-npc-head"
                    value={npcHead}
                    onChange={(e) => setNpcHead(e.target.value as HeadShapeId)}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                  >
                    {HEAD_SHAPE_PRESETS.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="new-npc-face" className="block font-semibold text-[#F8F7F4]">
                    Desain Mata
                  </label>
                  <select
                    id="new-npc-face"
                    value={npcFace}
                    onChange={(e) => setNpcFace(e.target.value as typeof npcFace)}
                    className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                  >
                    {EYE_DESIGN_OPTIONS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="new-npc-hair" className="block font-semibold text-[#F8F7F4]">
                  Rambut GLB (Opsional)
                </label>
                <select
                  id="new-npc-hair"
                  value={npcHairId}
                  onChange={(e) => setNpcHairId(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                >
                  <option value="">Tanpa Rambut GLB</option>
                  {availableHairs.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.fileName})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <span className="block font-semibold text-[#F8F7F4]">Warna Kulit (Default #ECC0A3)</span>
                <div className="flex flex-wrap items-center gap-2">
                  {SKIN_COLOR_SWATCHES.map((sw) => {
                    const cls = SKIN_BTN_CLASS[sw.hex.toLowerCase()] ?? 'bg-[#ecc0a3]';
                    const active = npcSkin.toLowerCase() === sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.label}
                        onClick={() => setNpcSkin(sw.hex)}
                        className={`w-7 h-7 rounded-lg border cursor-pointer ${cls} ${
                          active ? 'border-[#E5B454] ring-2 ring-[#E5B454]/50' : 'border-[#26262E]'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={handleCreateNpc}
                className="w-full min-h-[44px] rounded-lg bg-[#E5B454] text-[#0B0B0D] font-semibold hover:bg-[#F2BA59] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Buat NPC Khusus Episode
              </button>
            </div>
          )}

          {tab === 'import' && (
            <div className="space-y-3">
              <p className="text-[11px] text-[#8C8B86] leading-relaxed">
                Impor Character Package P0 (<span className="font-mono text-[#F4F3EF]">.zip</span> atau{' '}
                <span className="font-mono text-[#F4F3EF]">.json</span>) sebagai pemeran terisolasi di episode ini dengan validasi aset dan konflik ID.
              </p>
              <label className="min-h-[48px] w-full rounded-lg border border-dashed border-[#E5B454]/60 bg-[#0E0E13] hover:bg-[#131318] flex items-center justify-center gap-2 text-xs font-semibold text-[#E5B454] cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>{busyImport ? 'Memvalidasi paket...' : 'Pilih Paket Karakter (.zip / .json)'}</span>
                <input
                  type="file"
                  accept=".zip,.json,application/zip,application/json"
                  disabled={busyImport}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleImportPackage(f);
                    e.target.value = '';
                  }}
                  className="sr-only"
                />
              </label>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface SaveNpcToLibraryModalProps {
  member: EpisodeCastMember | null;
  existingPresets: CharacterPreset[];
  onClose: () => void;
  onConfirmSave: (payload: {
    member: EpisodeCastMember;
    targetName: string;
    lockAfterSave: boolean;
  }) => Promise<{ ok: boolean; error?: string; savedId?: string; message?: string }>;
}

export function SaveNpcToLibraryModal({
  member,
  existingPresets,
  onClose,
  onConfirmSave,
}: SaveNpcToLibraryModalProps) {
  const [targetName, setTargetName] = useState('');
  const [lockAfterSave, setLockAfterSave] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!member) return;
    setTargetName(member.name);
    setLockAfterSave(false);
    setErrorMsg(null);
    setSaving(false);
  }, [member]);

  if (!member) return null;

  const cleanName = targetName.trim();
  const duplicatePreset = existingPresets.find(
    (p) => p.name.trim().toLowerCase() === cleanName.toLowerCase()
  );

  const handleSubmit = async () => {
    if (!cleanName) {
      setErrorMsg('Nama karakter di Library tidak boleh kosong.');
      return;
    }
    if (duplicatePreset) {
      setErrorMsg(
        `Nama "${cleanName}" sudah digunakan oleh karakter lain di Character Library (${duplicatePreset.id}). Gunakan nama baru agar tidak menimpa karakter lain.`
      );
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    const res = await onConfirmSave({
      member,
      targetName: cleanName,
      lockAfterSave,
    });
    setSaving(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Gagal menyimpan NPC ke Character Library.');
      return;
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-npc-lib-title"
        className="w-full max-w-md rounded-xl bg-[#131318] border border-[#26262E] text-[#F4F3EF] shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#26262E] bg-[#0B0B0D] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BookmarkCheck className="w-4 h-4 text-[#E5B454] shrink-0" />
            <h2 id="save-npc-lib-title" className="font-display text-base font-semibold text-[#F8F7F4] truncate">
              Simpan NPC ke Character Library
            </h2>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Tutup"
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-[#26262E] bg-[#131318] text-[#F4F3EF] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-[#F87171]/45 bg-red-500/15 px-3 py-2 text-[#F87171] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <p className="text-[#8C8B86] leading-relaxed">
            Menyalin konfigurasi R15, pakaian, rambut GLB, dan thumbnail NPC{' '}
            <span className="text-[#F8F7F4] font-semibold">{member.name}</span> ke ID karakter baru di Character Library tanpa mengubah NPC asli episode.
          </p>

          <div className="space-y-1">
            <label htmlFor="save-npc-name" className="block font-semibold text-[#F8F7F4]">
              Nama Karakter Baru di Library
            </label>
            <input
              id="save-npc-name"
              type="text"
              value={targetName}
              onChange={(e) => {
                setTargetName(e.target.value);
                setErrorMsg(null);
              }}
              maxLength={60}
              className="w-full min-h-[42px] px-3 rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] focus:outline-none focus:border-[#E5B454]"
            />
            {duplicatePreset && (
              <p className="text-[11px] text-[#F87171]">
                Konflik nama: sudah ada karakter &ldquo;{duplicatePreset.name}&rdquo; di Library.
              </p>
            )}
          </div>

          <label className="flex items-center gap-2.5 rounded-lg border border-[#26262E] bg-[#0E0E13] px-3 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={lockAfterSave}
              onChange={(e) => setLockAfterSave(e.target.checked)}
              className="accent-[#E5B454] w-4 h-4"
            />
            <span className="text-xs text-[#F4F3EF]">
              Kunci karakter setelah tersimpan di Library (P0 Lock)
            </span>
          </label>
        </div>

        <div className="px-4 py-3 border-t border-[#26262E] bg-[#0B0B0D] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-lg border border-[#26262E] bg-[#131318] text-xs font-semibold text-[#F4F3EF] cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving || Boolean(duplicatePreset)}
            onClick={() => void handleSubmit()}
            className="min-h-[40px] px-4 rounded-lg bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] disabled:opacity-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" />
            {saving ? 'Menyimpan Permanen...' : 'Simpan ke Library'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface ResolveCastIssueModalProps {
  member: EpisodeCastMember | null;
  presets: CharacterPreset[];
  availableHairs: StoredGlbHairRecord[];
  onClose: () => void;
  onReplaceWithPreset: (castId: string, preset: CharacterPreset) => void;
  onApplyMissingAssetFix: (
    castId: string,
    fix: { hairRecord?: StoredGlbHairRecord | null; outfitId?: string }
  ) => void;
}

export function ResolveCastIssueModal({
  member,
  presets,
  availableHairs,
  onClose,
  onReplaceWithPreset,
  onApplyMissingAssetFix,
}: ResolveCastIssueModalProps) {
  if (!member) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="resolve-issue-title"
        className="w-full max-w-md max-h-[88dvh] flex flex-col rounded-xl bg-[#131318] border border-[#26262E] text-[#F4F3EF] shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#26262E] bg-[#0B0B0D] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#F87171] shrink-0" />
            <h2 id="resolve-issue-title" className="font-display text-base font-semibold text-[#F8F7F4] truncate">
              Resolusi Pemeran · {member.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-lg border border-[#26262E] bg-[#131318] text-[#F4F3EF] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
          <div className="rounded-lg border border-[#F87171]/45 bg-red-500/15 px-3 py-2.5 text-[#F87171] leading-relaxed">
            {member.validationMessage ||
              'Terdeteksi ID sumber atau aset GLB yang tidak ditemukan.'}
          </div>

          {member.validationStatus === 'missing_source' ? (
            <div className="space-y-2">
              <div className="font-semibold text-[#F8F7F4]">
                Pilih Karakter Pengganti dari Character Library:
              </div>
              {presets.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-[#26262E] bg-[#0E0E13] px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[#F8F7F4] truncate">{p.name}</div>
                    <div className="font-mono text-[11px] text-[#8C8B86] truncate">{p.id}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onReplaceWithPreset(member.castId, p);
                      onClose();
                    }}
                    className="min-h-[36px] px-3 rounded-lg bg-[#E5B454] text-[#0B0B0D] font-semibold hover:bg-[#F2BA59] shrink-0 cursor-pointer"
                  >
                    Pakai Karakter Ini
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="font-semibold text-[#F8F7F4]">
                  Pilih Rambut Pengganti:
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onApplyMissingAssetFix(member.castId, { hairRecord: null });
                    onClose();
                  }}
                  className="w-full min-h-[38px] px-3 rounded-lg border border-[#26262E] bg-[#0E0E13] text-left hover:border-[#E5B454] cursor-pointer"
                >
                  Lepas Aset Rambut GLB (Gunakan Tanpa Rambut GLB)
                </button>
                {availableHairs.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      onApplyMissingAssetFix(member.castId, { hairRecord: h });
                      onClose();
                    }}
                    className="w-full min-h-[38px] px-3 rounded-lg border border-[#26262E] bg-[#0E0E13] text-left hover:border-[#E5B454] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="truncate font-medium text-[#F4F3EF]">{h.name}</span>
                    <span className="font-mono text-[11px] text-[#8C8B86] truncate">
                      {h.fileName}
                    </span>
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                <div className="font-semibold text-[#F8F7F4]">
                  Atau Pulihkan Pakaian ke Koleksi Bawaan P0:
                </div>
                {CLOTHING_LIBRARY.slice(0, 6).map((cloth) => (
                  <button
                    key={cloth.id}
                    type="button"
                    onClick={() => {
                      onApplyMissingAssetFix(member.castId, { outfitId: cloth.id });
                      onClose();
                    }}
                    className="w-full min-h-[38px] px-3 rounded-lg border border-[#26262E] bg-[#0E0E13] text-left hover:border-[#E5B454] cursor-pointer"
                  >
                    {cloth.name}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
