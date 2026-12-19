import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookmarkCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileUp,
  Film,
  Info,
  Lock,
  MessageSquareText,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Users,
} from 'lucide-react';
import type { CharacterPreset } from './HairCustomizerPanel';
import type { StoredGlbAccessoryRecord } from '../studio/externalAccessoryStorage';
import type { StoredGlbHairRecord } from '../studio/externalHairStorage';
import type { LoadedExternalAccessoryAsset } from '../studio/gltfAccessoryLoader';
import type { LoadedExternalClothingAsset } from '../studio/gltfClothingLoader';
import type { LoadedExternalHairAsset } from '../studio/gltfHairLoader';
import type { ModularLibraryItem } from '../studio/modularLibraryModels';
import type { ImportedCharacterPackageResult } from '../studio/characterProfileBundle';
import {
  DUNIA_ANEH_TEST_STORYBOARD,
  parseStructuredStoryboardJson,
  type StoryboardResolutionContext,
  type StructuredStoryboardInput,
} from '../studio/episodeCastIntegration';
import {
  addCueToStoryboard,
  addSceneToStoryboard,
  addShotToScene,
  addWorldPropToScene,
  duplicateSceneInStoryboard,
  duplicateShotInScene,
  mergeCameraSpecPatch,
  mergeLightingSpecPatch,
  removeCueFromStoryboard,
  removeSceneFromStoryboard,
  removeShotFromScene,
  removeWorldPropFromScene,
  reorderCueInStoryboard,
  reorderSceneInStoryboard,
  reorderShotInScene,
  updateCueInStoryboard,
  updateSceneInStoryboard,
  updateShotInScene,
  updateWorldPropInScene,
} from '../studio/storyboardCrudEngine';
import { buildWordByWordSubtitleChunks } from '../studio/subtitleEngine';
import { EXPRESSION_PRESETS } from '../studio/faceEngine';
import {
  formatTimecodeMs,
  PERMANENT_SUBTITLE_STANDARD,
  type CastAssetReferences,
  type CastCharacterSnapshotConfig,
  type EpisodeAudioAssetMeta,
  type EpisodeCastMember,
  type EpisodeCueKind,
  type KiboverseEpisodeRecord,
  type LightingMoodProfileId,
  type StoryboardDraftState,
  type StoryboardSceneSkeleton,
  type StoryboardShotSkeleton,
} from '../types/productionLayout';
import { EpisodeCastModal, type EpisodeCastModalMode } from './EpisodeCastModal';
import { validateEpisodeCameras } from '../studio/cameraEngine';
import { flattenEpisodeShots, validateEpisodeProduction } from '../studio/motionEngine';
import { LIGHTING_MOOD_PROFILE_LIST, VISUAL_PARAM_RANGES } from '../studio/visualPresetEngine';
import { resolveSceneLocation, validateEpisodeWorld } from '../studio/worldEngine';
import { SceneWorldPanel } from './SceneWorldPanel';
import { ShotCameraPanel } from './ShotCameraPanel';
import { ShotProductionPanel } from './ShotProductionPanel';
import {
  AddEpisodeCastModal,
  ResolveCastIssueModal,
  SaveNpcToLibraryModal,
} from './AddEpisodeCastModal';
import { StoryboardImportPanel } from './StoryboardImportPanel';

interface StoryboardViewProps {
  episodeId?: string;
  episodes?: KiboverseEpisodeRecord[];
  draft: StoryboardDraftState;
  audioMediaAssets?: Record<string, EpisodeAudioAssetMeta>;
  hasActiveEpisode?: boolean;
  onChangeDraft: (next: StoryboardDraftState) => void;
  onExportEpisodeJson?: () => void;
  onSeekToShotInPemutar?: (startSec: number) => void;
  onCommitBuiltStoryboardEpisode?: (episode: KiboverseEpisodeRecord) => Promise<void>;
  presets: CharacterPreset[];
  availableHairs: StoredGlbHairRecord[];
  availableAccessories: StoredGlbAccessoryRecord[];
  modularClothingItems: ModularLibraryItem[];
  resolutionCtx: StoryboardResolutionContext;
  onIngestStructuredStoryboard: (input: StructuredStoryboardInput) => {
    resolvedCount: number;
    conflictCount: number;
    missingCount: number;
    dedupedCount: number;
  };
  onSaveCastChanges: (payload: {
    castId: string;
    name: string;
    role: string;
    age?: string;
    gender?: string;
    heightCm?: number;
    shoeStyle?: string;
    snapshotConfig: CastCharacterSnapshotConfig;
    assetRefs: CastAssetReferences;
    thumbnail: string;
  }) => void;
  onResetCastToBaseline: (castId: string) => EpisodeCastMember | null;
  onRemoveCastMember: (castId: string) => void;
  onResolveCastConflict: (
    castId: string,
    choice: 'keep_local' | 'overwrite_from_storyboard'
  ) => void;
  onReplaceCastWithPreset: (castId: string, preset: CharacterPreset) => void;
  onApplyMissingAssetFix: (
    castId: string,
    fix: { hairRecord?: StoredGlbHairRecord | null; outfitId?: string }
  ) => void;
  onAddCastMember: (
    member: EpisodeCastMember,
    importedBinaries?: ImportedCharacterPackageResult
  ) => void;
  onSaveNpcToLibrary: (payload: {
    member: EpisodeCastMember;
    targetName: string;
    lockAfterSave: boolean;
  }) => Promise<{ ok: boolean; error?: string; savedId?: string; message?: string }>;
  resolveHairAsset: (
    member: EpisodeCastMember,
    hairId: string | null | undefined
  ) => Promise<{
    asset: LoadedExternalHairAsset | null;
    record: StoredGlbHairRecord | null;
    error?: string;
  }>;
  resolveClothingAsset: (
    member: EpisodeCastMember,
    outfitId: string
  ) => Promise<LoadedExternalClothingAsset | null>;
  resolveAccessoryAsset: (
    member: EpisodeCastMember,
    accId: string | null | undefined
  ) => Promise<{
    asset: LoadedExternalAccessoryAsset | null;
    record: StoredGlbAccessoryRecord | null;
  }>;
}

export function StoryboardView({
  episodeId = '',
  episodes = [],
  draft,
  audioMediaAssets = {},
  hasActiveEpisode = true,
  onChangeDraft,
  onExportEpisodeJson,
  onSeekToShotInPemutar,
  onCommitBuiltStoryboardEpisode,
  presets,
  availableHairs,
  availableAccessories,
  modularClothingItems,
  resolutionCtx,
  onIngestStructuredStoryboard,
  onSaveCastChanges,
  onResetCastToBaseline,
  onRemoveCastMember,
  onResolveCastConflict,
  onReplaceCastWithPreset,
  onApplyMissingAssetFix,
  onAddCastMember,
  onSaveNpcToLibrary,
  resolveHairAsset,
  resolveClothingAsset,
  resolveAccessoryAsset,
}: StoryboardViewProps) {
  const [metadataOpen, setMetadataOpen] = useState(true);
  const [importOpen, setImportOpen] = useState(true);
  const [castOpen, setCastOpen] = useState(true);
  const [scenesOpen, setScenesOpen] = useState(true);
  const [cuesOpen, setCuesOpen] = useState(true);

  const [editingSceneIds, setEditingSceneIds] = useState<Record<string, boolean>>({});
  const [editingShotIds, setEditingShotIds] = useState<Record<string, boolean>>({});
  const [expandedPlanningShotIds, setExpandedPlanningShotIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteSceneId, setConfirmDeleteSceneId] = useState<string | null>(null);
  const [confirmDeleteCastId, setConfirmDeleteCastId] = useState<string | null>(null);
  const [editingCastMetaId, setEditingCastMetaId] = useState<string | null>(null);

  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [activeModalCastId, setActiveModalCastId] = useState<string | null>(null);
  const [activeModalMode, setActiveModalMode] = useState<EpisodeCastModalMode>('preview');
  const [addCastOpen, setAddCastOpen] = useState(false);
  const [saveNpcTargetId, setSaveNpcTargetId] = useState<string | null>(null);
  const [resolveIssueCastId, setResolveIssueCastId] = useState<string | null>(null);

  const permanentCast = draft.cast.filter((c) => c.kind === 'library');
  const npcCast = draft.cast.filter((c) => c.kind === 'npc');
  const castById = new Map(draft.cast.map((c) => [c.castId, c]));
  const cuesList = draft.cues ?? [];
  const allShots = draft.scenes.flatMap((sc) =>
    sc.shots.map((sh) => ({ ...sh, sceneTitle: sc.title }))
  );

  const totalCast = draft.cast.length;
  const totalScenes = draft.scenes.length;
  const totalShots = allShots.length;
  const totalCues = cuesList.length;
  const totalDurationSec = draft.scenes.reduce((sum, sc) => sum + (sc.durationSec || 0), 0);
  const validationReport = useMemo(() => validateEpisodeProduction(draft), [draft]);
  const worldValidation = useMemo(
    () => validateEpisodeWorld(draft.world, { scenes: draft.scenes, cast: draft.cast }),
    [draft.world, draft.scenes, draft.cast]
  );
  const cameraValidation = useMemo(() => {
    const flatShots = flattenEpisodeShots(draft.scenes);
    const epLike = {
      episodeId: episodeId || draft.draftId || 'draft',
      cast: draft.cast,
      scenes: draft.scenes,
      durationSec: totalDurationSec,
      motionCues: draft.motionCues,
      expressionCues: draft.expressionCues,
      world: draft.world,
    } as unknown as KiboverseEpisodeRecord;
    return validateEpisodeCameras(epLike, flatShots);
  }, [episodeId, draft.draftId, draft.cast, draft.scenes, draft.motionCues, draft.expressionCues, draft.world, totalDurationSec]);
  const combinedErrorCount =
    validationReport.errorCount + worldValidation.errorCount + cameraValidation.errorCount;
  const combinedWarningCount =
    validationReport.warningCount + worldValidation.warningCount + cameraValidation.warningCount;
  const [validationOpen, setValidationOpen] = useState(false);

  const activeModalMember =
    activeModalCastId ? draft.cast.find((c) => c.castId === activeModalCastId) ?? null : null;
  const saveNpcMember =
    saveNpcTargetId ? draft.cast.find((c) => c.castId === saveNpcTargetId) ?? null : null;
  const resolveIssueMember =
    resolveIssueCastId ? draft.cast.find((c) => c.castId === resolveIssueCastId) ?? null : null;

  const handleLoadSampleStoryboard = () => {
    setStatusError(null);
    const res = onIngestStructuredStoryboard(DUNIA_ANEH_TEST_STORYBOARD);
    setCastOpen(true);
    setScenesOpen(true);
    const details: string[] = [
      `${res.resolvedCount} pemeran teresolusi (Kibo & Lumi terkunci + 2 NPC deterministik)`,
    ];
    if (res.conflictCount > 0) details.push(`${res.conflictCount} konflik edit lokal menunggu pilihan`);
    if (res.missingCount > 0) details.push(`${res.missingCount} masalah ID/aset perlu resolusi`);
    if (res.dedupedCount > 0) details.push(`${res.dedupedCount} duplikat dicegah`);
    setStatusNotice(`Contoh uji "Dunia Aneh - contoh" dimuat: ${details.join(' · ')}.`);
  };

  const handleImportJsonFile = async (file: File) => {
    setStatusError(null);
    setStatusNotice(null);
    try {
      const text = await file.text();
      const parsed = parseStructuredStoryboardJson(text);
      if (!parsed.ok) {
        setStatusError(parsed.error);
        return;
      }
      const res = onIngestStructuredStoryboard(parsed.data);
      setCastOpen(true);
      setScenesOpen(true);
      const parts = [`${res.resolvedCount} pemeran`, `${parsed.data.scenes.length} adegan`];
      if (res.conflictCount > 0) parts.push(`${res.conflictCount} konflik ID`);
      if (res.missingCount > 0) parts.push(`${res.missingCount} ID/aset perlu resolusi`);
      if (res.dedupedCount > 0) parts.push(`${res.dedupedCount} duplikat dicegah`);
      setStatusNotice(`Storyboard "${parsed.data.episodeTitle || file.name}" diimpor (${parts.join(', ')}).`);
    } catch (err) {
      setStatusError(err instanceof Error ? err.message : 'Gagal membaca file storyboard.');
    }
  };

  const handleAddScene = () => {
    const { nextDraft, sceneId } = addSceneToStoryboard(draft);
    onChangeDraft(nextDraft);
    setScenesOpen(true);
    setEditingSceneIds((prev) => ({ ...prev, [sceneId]: true }));
    setStatusNotice('Adegan baru ditambahkan ke storyboard.');
  };

  const handleAddShot = (sceneId: string) => {
    const { nextDraft, shotId } = addShotToScene(draft, sceneId);
    onChangeDraft(nextDraft);
    if (shotId) {
      setEditingShotIds((prev) => ({ ...prev, [shotId]: true }));
    }
    setStatusNotice('Shot baru ditambahkan (mendukung shot lingkungan 0 pemeran atau berpemeran).');
  };

  const handleAddCue = (kind: EpisodeCueKind = 'narration') => {
    const defaultSpeaker =
      kind === 'dialogue' && draft.cast[0]
        ? { id: draft.cast[0].castId, name: draft.cast[0].name }
        : { id: 'narrator', name: 'Narator' };
    const { nextDraft } = addCueToStoryboard(draft, {
      kind,
      speakerId: defaultSpeaker.id,
      speakerName: defaultSpeaker.name,
    });
    onChangeDraft(nextDraft);
    setCuesOpen(true);
    setStatusNotice(`Cue ${kind === 'dialogue' ? 'dialog' : 'narasi'} ditambahkan.`);
  };

  const renderCastCard = (member: EpisodeCastMember) => {
    const isDeleteConfirmOpen = confirmDeleteCastId === member.castId;
    const isMetaOpen = editingCastMetaId === member.castId;
    const isConflict = member.validationStatus === 'id_conflict';
    const isMissing =
      member.validationStatus === 'missing_source' || member.validationStatus === 'missing_asset';

    return (
      <div
        key={member.castId}
        className="rounded-xl border border-[#26262E] bg-[#0E0E13] p-3 space-y-2.5"
      >
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-lg border border-[#26262E] bg-[#131318] overflow-hidden shrink-0 flex items-center justify-center font-display text-base font-semibold text-[#E5B454]">
            {member.thumbnail ? (
              <img
                src={member.thumbnail}
                alt={member.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <span>{member.name.slice(0, 1).toUpperCase()}</span>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-semibold text-[#F8F7F4] truncate">
                {member.name}
              </span>
              {member.sourceLocked && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E5B454]/15 border border-[#E5B454]/40 text-[10px] font-mono text-[#E5B454]">
                  <Lock className="w-2.5 h-2.5" />
                  Terkunci
                </span>
              )}
              {member.localOverride && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#26262E] text-[10px] font-mono text-[#F2BA59]">
                  Edit Lokal
                </span>
              )}
              {member.kind === 'npc' && member.promotedLibraryId && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-[#4ADE80]/40 text-[10px] font-mono text-[#4ADE80]">
                  <BookmarkCheck className="w-2.5 h-2.5" />
                  Library
                </span>
              )}
            </div>

            <div className="text-xs text-[#8C8B86] flex items-center gap-2 flex-wrap">
              <span>
                {member.role} ·{' '}
                {member.kind === 'library' ? 'Library' : 'khusus episode'}
              </span>
              {member.heightCm && (
                <span className="font-mono text-[11px] text-[#8C8B86]">· {member.heightCm} cm</span>
              )}
              {member.shotRefs.length > 0 && (
                <span className="font-mono text-[11px] text-[#8C8B86]">
                  · {member.shotRefs.length} shot
                </span>
              )}
            </div>
          </div>
        </div>

        {(isMissing || isConflict) && (
          <div
            role="alert"
            className="rounded-lg border border-[#F87171]/45 bg-red-500/15 p-2.5 text-[11px] text-[#F87171] space-y-2"
          >
            <div className="flex items-start gap-1.5 leading-relaxed">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{member.validationMessage || 'Status pemeran perlu pemeriksaan.'}</span>
            </div>

            {isConflict && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onResolveCastConflict(member.castId, 'keep_local');
                    setStatusNotice(`Edit lokal "${member.name}" dipertahankan.`);
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded bg-[#E5B454] text-[#0B0B0D] font-semibold cursor-pointer"
                >
                  Pertahankan Edit Lokal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResolveCastConflict(member.castId, 'overwrite_from_storyboard');
                    setStatusNotice(`Pemeran "${member.name}" diperbarui sesuai storyboard baru.`);
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF] font-semibold cursor-pointer"
                >
                  Timpa dari Storyboard
                </button>
              </div>
            )}

            {isMissing && (
              <div>
                <button
                  type="button"
                  onClick={() => setResolveIssueCastId(member.castId)}
                  className="min-h-[34px] px-3 py-1 rounded bg-[#E5B454] text-[#0B0B0D] font-semibold cursor-pointer inline-flex items-center gap-1"
                >
                  <Sparkles className="w-3 h-3" />
                  Pilih Pengganti / Perbaiki Aset
                </button>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center flex-wrap gap-x-3 gap-y-1.5 pt-0.5 text-xs">
          <button
            type="button"
            onClick={() => {
              setActiveModalCastId(member.castId);
              setActiveModalMode('preview');
            }}
            className="min-h-[34px] inline-flex items-center gap-1 text-[#E5B454] hover:text-[#F2BA59] font-medium cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            Preview
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveModalCastId(member.castId);
              setActiveModalMode('edit');
            }}
            className="min-h-[34px] inline-flex items-center gap-1 text-[#E5B454] hover:text-[#F2BA59] font-medium cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            Edit 3D
          </button>

          <button
            type="button"
            onClick={() =>
              setEditingCastMetaId((prev) => (prev === member.castId ? null : member.castId))
            }
            className="min-h-[34px] inline-flex items-center gap-1 text-[#8C8B86] hover:text-[#F4F3EF] font-medium cursor-pointer"
          >
            Spec P2
          </button>

          {member.kind === 'library' ? (
            <button
              type="button"
              onClick={() => {
                setActiveModalCastId(member.castId);
                setActiveModalMode('source_detail');
              }}
              className="min-h-[34px] inline-flex items-center gap-1 text-[#E5B454] hover:text-[#F2BA59] font-medium cursor-pointer"
            >
              <Info className="w-3.5 h-3.5" />
              Detail sumber
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setSaveNpcTargetId(member.castId)}
              className="min-h-[34px] inline-flex items-center gap-1 text-[#E5B454] hover:text-[#F2BA59] font-medium cursor-pointer"
            >
              <BookmarkCheck className="w-3.5 h-3.5" />
              Simpan ke Library
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              setConfirmDeleteCastId((prev) =>
                prev === member.castId ? null : member.castId
              )
            }
            aria-label={`Hapus pemeran ${member.name}`}
            className="min-h-[34px] ml-auto inline-flex items-center gap-1 text-[#8C8B86] hover:text-[#F87171] font-medium cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Hapus
          </button>
        </div>

        {isMetaOpen && (
          <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
            <div>
              <label className="block text-[#8C8B86] mb-1">Usia</label>
              <input
                type="text"
                value={member.age ?? ''}
                onChange={(e) =>
                  onChangeDraft({
                    ...draft,
                    cast: draft.cast.map((c) =>
                      c.castId === member.castId ? { ...c, age: e.target.value } : c
                    ),
                  })
                }
                placeholder="mis. 21"
                className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
              />
            </div>
            <div>
              <label className="block text-[#8C8B86] mb-1">Gender</label>
              <input
                type="text"
                value={member.gender ?? ''}
                onChange={(e) =>
                  onChangeDraft({
                    ...draft,
                    cast: draft.cast.map((c) =>
                      c.castId === member.castId ? { ...c, gender: e.target.value } : c
                    ),
                  })
                }
                placeholder="L / P"
                className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
              />
            </div>
            <div>
              <label className="block text-[#8C8B86] mb-1">Tinggi (cm)</label>
              <input
                type="number"
                min={60}
                max={260}
                value={member.heightCm ?? 168}
                onChange={(e) =>
                  onChangeDraft({
                    ...draft,
                    cast: draft.cast.map((c) =>
                      c.castId === member.castId
                        ? { ...c, heightCm: Math.max(60, Number(e.target.value) || 168) }
                        : c
                    ),
                  })
                }
                className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
              />
            </div>
            <div>
              <label className="block text-[#8C8B86] mb-1">Sepatu</label>
              <input
                type="text"
                value={member.shoeStyle ?? ''}
                onChange={(e) =>
                  onChangeDraft({
                    ...draft,
                    cast: draft.cast.map((c) =>
                      c.castId === member.castId ? { ...c, shoeStyle: e.target.value } : c
                    ),
                  })
                }
                placeholder="Sneakers / Loafer"
                className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
              />
            </div>
          </div>
        )}

        {isDeleteConfirmOpen && (
          <div className="rounded-lg border border-[#F87171]/45 bg-[#131318] p-2.5 text-[11px] space-y-2">
            <p className="text-[#F4F3EF] leading-relaxed">
              {member.shotRefs.length > 0
                ? `${member.shotRefs.length} shot merujuk "${member.name}" dan akan ditandai Perlu Perbaikan. Karakter sumber di Character Library tetap aman.`
                : `Hapus "${member.name}" dari daftar Pemeran Episode ini? Karakter di Library tidak ikut terhapus.`}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onRemoveCastMember(member.castId);
                  setConfirmDeleteCastId(null);
                  setStatusNotice(
                    member.shotRefs.length > 0
                      ? `Pemeran "${member.name}" dihapus dan ${member.shotRefs.length} shot ditandai referencesNeedFix.`
                      : `Pemeran "${member.name}" dihapus dari episode.`
                  );
                }}
                className="min-h-[34px] px-3 py-1 rounded bg-[#F87171] text-[#0B0B0D] font-semibold cursor-pointer"
              >
                Konfirmasi Hapus
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteCastId(null)}
                className="min-h-[34px] px-3 py-1 rounded border border-[#26262E] text-[#F4F3EF] cursor-pointer"
              >
                Batal
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderShotCard = (scene: StoryboardSceneSkeleton, shot: StoryboardShotSkeleton, idx: number) => {
    const showPlanning = Boolean(expandedPlanningShotIds[shot.id]);
    const isEditingShot = Boolean(editingShotIds[shot.id]);
    const refs = shot.castRefs ?? [];

    return (
      <div
        key={shot.id}
        className="rounded-lg border border-[#26262E] bg-[#0E0E13] p-2.5 space-y-2 text-xs"
      >
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => {
                onSeekToShotInPemutar?.(shot.startSec ?? 0);
              }}
              title="Seek ke posisi shot ini di Pemutar"
              className="min-h-[34px] px-2 py-1 rounded border border-[#E5B454]/45 bg-[#131318] hover:bg-[#E5B454] text-[#E5B454] hover:text-[#0B0B0D] font-mono tabular-nums text-[11px] inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
            >
              <Play className="w-3 h-3" />
              {shot.startTimecode}
            </button>
            <div className="min-w-0">
              <div className="font-medium text-[#F4F3EF] truncate">{shot.title}</div>
              <div className="font-mono text-[10px] text-[#8C8B86]">
                {(shot.framing || 'Medium Shot')} · {shot.durationSec.toFixed(1)}s
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={idx === 0}
              aria-label={`Pindah shot ${shot.title} ke atas`}
              onClick={() => onChangeDraft(reorderShotInScene(draft, scene.id, shot.id, 'up'))}
              className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded border border-[#26262E] text-[#8C8B86] hover:text-[#F4F3EF] disabled:opacity-35 cursor-pointer"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={idx === scene.shots.length - 1}
              aria-label={`Pindah shot ${shot.title} ke bawah`}
              onClick={() => onChangeDraft(reorderShotInScene(draft, scene.id, shot.id, 'down'))}
              className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded border border-[#26262E] text-[#8C8B86] hover:text-[#F4F3EF] disabled:opacity-35 cursor-pointer"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              aria-label={`Edit shot ${shot.title}`}
              onClick={() =>
                setEditingShotIds((prev) => ({ ...prev, [shot.id]: !prev[shot.id] }))
              }
              className={`min-h-[30px] px-2 rounded border text-[11px] font-medium cursor-pointer ${
                isEditingShot
                  ? 'border-[#E5B454] bg-[#E5B454] text-[#0B0B0D]'
                  : 'border-[#26262E] bg-[#131318] text-[#F4F3EF] hover:border-[#E5B454]'
              }`}
            >
              Edit
            </button>
            <button
              type="button"
              aria-label={`Duplikat shot ${shot.title}`}
              onClick={() => {
                const { nextDraft } = duplicateShotInScene(draft, scene.id, shot.id);
                onChangeDraft(nextDraft);
                setStatusNotice(`Shot "${shot.title}" diduplikat.`);
              }}
              className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded border border-[#26262E] text-[#8C8B86] hover:text-[#E5B454] cursor-pointer"
            >
              <Copy className="w-3 h-3" />
            </button>
            <button
              type="button"
              aria-label={`Hapus shot ${shot.title}`}
              onClick={() => {
                onChangeDraft(removeShotFromScene(draft, scene.id, shot.id));
                setStatusNotice(`Shot "${shot.title}" dihapus.`);
              }}
              className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded border border-[#26262E] text-[#8C8B86] hover:text-[#F87171] cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Shot Cast Pills / Environment Badge */}
        {refs.length === 0 ? (
          <div className="text-[11px] font-mono text-[#8C8B86]">
            Shot Lingkungan (0 pemeran — valid)
          </div>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {refs.map((cid) => {
              const cm = castById.get(cid);
              return (
                <span
                  key={cid}
                  className={`px-2 py-0.5 rounded text-[11px] border ${
                    cm
                      ? 'border-[#26262E] bg-[#131318] text-[#F4F3EF]'
                      : 'border-[#F87171]/50 bg-red-500/15 text-[#F87171]'
                  }`}
                >
                  {cm ? cm.name : `${cid} (hilang)`}
                </span>
              );
            })}
          </div>
        )}

        {shot.referencesNeedFix && (
          <div
            role="alert"
            className="text-[11px] text-[#F87171] flex items-center gap-1.5 rounded border border-[#F87171]/40 bg-red-500/10 px-2 py-1.5"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              referencesNeedFix: pemeran hilang ({(shot.missingCastIds ?? []).join(', ')}) — pilih ulang atau bersihkan referensi di Edit Shot.
            </span>
          </div>
        )}

        {isEditingShot && (
          <div className="rounded-lg border border-[#E5B454]/35 bg-[#131318] p-3 space-y-2.5 text-[11px]">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="sm:col-span-2">
                <label className="block text-[#8C8B86] mb-1">Judul Shot</label>
                <input
                  type="text"
                  value={shot.title}
                  onChange={(e) =>
                    onChangeDraft(
                      updateShotInScene(draft, scene.id, shot.id, { title: e.target.value })
                    )
                  }
                  className="w-full min-h-[36px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                />
              </div>
              <div>
                <label className="block text-[#8C8B86] mb-1">Durasi (detik)</label>
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  value={shot.durationSec}
                  onChange={(e) => {
                    const dur = Math.max(0.5, Number(e.target.value) || 0.5);
                    onChangeDraft(
                      updateShotInScene(draft, scene.id, shot.id, { durationSec: dur })
                    );
                  }}
                  className="w-full min-h-[36px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[#8C8B86] mb-1">Framing</label>
                <input
                  type="text"
                  value={shot.framing ?? ''}
                  onChange={(e) =>
                    onChangeDraft(
                      updateShotInScene(draft, scene.id, shot.id, { framing: e.target.value })
                    )
                  }
                  placeholder="Wide / Medium / Close-Up"
                  className="w-full min-h-[36px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                />
              </div>
              <div>
                <label className="block text-[#8C8B86] mb-1">Cue Dialog / Narasi</label>
                <input
                  type="text"
                  value={shot.dialogueCue ?? ''}
                  onChange={(e) =>
                    onChangeDraft(
                      updateShotInScene(draft, scene.id, shot.id, { dialogueCue: e.target.value })
                    )
                  }
                  placeholder="Ringkasan dialog pada shot"
                  className="w-full min-h-[36px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[#8C8B86] mb-1">Aksi Shot</label>
              <input
                type="text"
                value={shot.action ?? ''}
                onChange={(e) =>
                  onChangeDraft(
                    updateShotInScene(draft, scene.id, shot.id, { action: e.target.value })
                  )
                }
                placeholder="Aksi karakter / pergerakan objek di shot ini"
                className="w-full min-h-[36px] px-2.5 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
              />
            </div>

            {/* Cast Ref Checkboxes */}
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#8C8B86]">Pemeran di Shot Ini (boleh 0 untuk shot lingkungan)</span>
                {(shot.missingCastIds?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDraft(
                        updateShotInScene(draft, scene.id, shot.id, {
                          castRefs: refs.filter((id) => castById.has(id)),
                        })
                      )
                    }
                    className="text-[#E5B454] hover:underline cursor-pointer"
                  >
                    Bersihkan Ref Hilang
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {draft.cast.map((member) => {
                  const checked = refs.includes(member.castId);
                  return (
                    <button
                      key={member.castId}
                      type="button"
                      onClick={() => {
                        const nextRefs = checked
                          ? refs.filter((id) => id !== member.castId)
                          : [...refs, member.castId];
                        onChangeDraft(
                          updateShotInScene(draft, scene.id, shot.id, { castRefs: nextRefs })
                        );
                      }}
                      className={`min-h-[32px] px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer ${
                        checked
                          ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                          : 'bg-[#0E0E13] text-[#F4F3EF] border-[#26262E]'
                      }`}
                    >
                      {member.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* P2 Camera & Lighting Planning Contract */}
            <div className="pt-1 border-t border-[#26262E] space-y-2">
              <div className="font-semibold text-[#E5B454]">Kontrak Kamera &amp; Lighting (P2 Ready)</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="block text-[#8C8B86] mb-1">Lensa (mm)</label>
                  <input
                    type="number"
                    min={12}
                    max={200}
                    value={shot.cameraSpec?.lensMm ?? 35}
                    onChange={(e) =>
                      onChangeDraft(
                        updateShotInScene(draft, scene.id, shot.id, {
                          cameraSpec: mergeCameraSpecPatch(shot.cameraSpec, {
                            lensMm: Number(e.target.value) || 35,
                          }),
                        })
                      )
                    }
                    className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                  />
                </div>
                <div>
                  <label className="block text-[#8C8B86] mb-1">Gerak Kamera</label>
                  <input
                    type="text"
                    value={shot.cameraSpec?.motion ?? ''}
                    onChange={(e) =>
                      onChangeDraft(
                        updateShotInScene(draft, scene.id, shot.id, {
                          cameraSpec: mergeCameraSpecPatch(shot.cameraSpec, {
                            motion: e.target.value,
                          }),
                        })
                      )
                    }
                    placeholder="statis / orbit / dolly"
                    className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                  />
                </div>
                <div>
                  <label className="block text-[#8C8B86] mb-1">Sumber Lighting</label>
                  <input
                    type="text"
                    value={shot.lightingSpec?.source ?? ''}
                    onChange={(e) =>
                      onChangeDraft(
                        updateShotInScene(draft, scene.id, shot.id, {
                          lightingSpec: mergeLightingSpecPatch(shot.lightingSpec, {
                            source: e.target.value,
                          }),
                        })
                      )
                    }
                    placeholder="Key Light / Neon"
                    className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                  />
                </div>
                <div>
                  <label className="block text-[#8C8B86] mb-1">Bayangan</label>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDraft(
                        updateShotInScene(draft, scene.id, shot.id, {
                          lightingSpec: mergeLightingSpecPatch(shot.lightingSpec, {
                            shadows: !(shot.lightingSpec?.shadows ?? true),
                          }),
                        })
                      )
                    }
                    className={`w-full min-h-[34px] rounded border font-semibold cursor-pointer ${
                      shot.lightingSpec?.shadows ?? true
                        ? 'bg-[#E5B454] text-[#0B0B0D] border-[#E5B454]'
                        : 'bg-[#0E0E13] text-[#8C8B86] border-[#26262E]'
                    }`}
                  >
                    {shot.lightingSpec?.shadows ?? true ? 'Aktif' : 'Nonaktif'}
                  </button>
                </div>

                {/* P2.5 shared shot lighting override (same ShotLightingSpec3D as Pemutar) */}
                <div className="col-span-full rounded-lg border border-[#26262E] bg-[#0B0B0F] p-2 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#E5B454]">
                      <Sun className="w-3 h-3" aria-hidden="true" />
                      Profil Visual Shot (P2.5 · sinkron Pemutar)
                    </span>
                    {shot.lightingSpec && (
                      <button
                        type="button"
                        onClick={() =>
                          onChangeDraft(
                            updateShotInScene(draft, scene.id, shot.id, {
                              lightingSpec: undefined,
                            })
                          )
                        }
                        className="inline-flex items-center gap-1 text-[10px] text-[#8C8B86] hover:text-[#E5B454] cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <label className="block min-w-0 col-span-2 sm:col-span-1">
                      <span className="block text-[10px] text-[#8C8B86] mb-1">Profil Visual</span>
                      <select
                        aria-label={`Profil visual shot ${shot.id}`}
                        value={shot.lightingSpec?.profileId ?? 'auto'}
                        onChange={(e) => {
                          const val = e.target.value as LightingMoodProfileId;
                          onChangeDraft(
                            updateShotInScene(draft, scene.id, shot.id, {
                              lightingSpec: mergeLightingSpecPatch(shot.lightingSpec, {
                                profileId: val === 'auto' ? undefined : val,
                              }),
                            })
                          );
                        }}
                        className="w-full min-h-[32px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[11px] text-[#F4F3EF]"
                      >
                        <option value="auto">Ikuti Adegan</option>
                        {LIGHTING_MOOD_PROFILE_LIST.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block min-w-0">
                      <span className="block text-[10px] text-[#8C8B86] mb-1">Exposure</span>
                      <input
                        type="number"
                        aria-label={`Exposure shot ${shot.id}`}
                        min={VISUAL_PARAM_RANGES.exposure.min}
                        max={VISUAL_PARAM_RANGES.exposure.max}
                        step={VISUAL_PARAM_RANGES.exposure.step}
                        value={shot.lightingSpec?.exposure ?? ''}
                        placeholder="Ikuti"
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          const num = raw === '' ? undefined : Number(raw);
                          onChangeDraft(
                            updateShotInScene(draft, scene.id, shot.id, {
                              lightingSpec: mergeLightingSpecPatch(shot.lightingSpec, {
                                exposure: num !== undefined && Number.isFinite(num) ? num : undefined,
                              }),
                            })
                          );
                        }}
                        className="w-full min-h-[32px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[11px] text-[#F4F3EF]"
                      />
                    </label>
                    <label className="block min-w-0">
                      <span className="block text-[10px] text-[#8C8B86] mb-1">Key Light</span>
                      <input
                        type="number"
                        aria-label={`Key light shot ${shot.id}`}
                        min={VISUAL_PARAM_RANGES.keyIntensity.min}
                        max={VISUAL_PARAM_RANGES.keyIntensity.max}
                        step={VISUAL_PARAM_RANGES.keyIntensity.step}
                        value={shot.lightingSpec?.keyIntensity ?? ''}
                        placeholder="Ikuti"
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          const num = raw === '' ? undefined : Number(raw);
                          onChangeDraft(
                            updateShotInScene(draft, scene.id, shot.id, {
                              lightingSpec: mergeLightingSpecPatch(shot.lightingSpec, {
                                keyIntensity: num !== undefined && Number.isFinite(num) ? num : undefined,
                              }),
                            })
                          );
                        }}
                        className="w-full min-h-[32px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[11px] text-[#F4F3EF]"
                      />
                    </label>
                    <label className="block min-w-0">
                      <span className="block text-[10px] text-[#8C8B86] mb-1">Warna Key</span>
                      <div className="flex items-center gap-1 min-h-[32px] px-1.5 rounded border border-[#26262E] bg-[#0E0E13]">
                        <input
                          type="color"
                          aria-label={`Warna key shot ${shot.id}`}
                          value={shot.lightingSpec?.keyColorHex ?? '#FFF6E8'}
                          onChange={(e) =>
                            onChangeDraft(
                              updateShotInScene(draft, scene.id, shot.id, {
                                lightingSpec: mergeLightingSpecPatch(shot.lightingSpec, {
                                  keyColorHex: e.target.value.toUpperCase(),
                                }),
                              })
                            )
                          }
                          className="w-5 h-5 border-0 bg-transparent p-0 cursor-pointer shrink-0"
                        />
                        <span className="font-mono text-[9px] text-[#8C8B86] truncate">
                          {shot.lightingSpec?.keyColorHex ?? 'Auto'}
                        </span>
                      </div>
                    </label>
                  </div>
                </div>
              </div>

              <p className="text-[10px] text-[#8C8B86] pt-1">
                Atur posisi (cm), duplicate actorId, motion cue (40 motion), dan expression cue pada panel lipat{' '}
                <span className="text-[#E5B454] font-medium">Aktor &amp; Cue P2</span> di bawah kartu shot.
              </p>
            </div>
          </div>
        )}

        <ShotProductionPanel
          shot={shot}
          cast={draft.cast}
          issues={validationReport.issuesByShotId[shot.id] ?? []}
          onPatchShot={(patch) =>
            onChangeDraft(updateShotInScene(draft, scene.id, shot.id, patch))
          }
        />

        {(() => {
          const activeLoc = resolveSceneLocation(draft.world, scene.locationId);
          const locProps = activeLoc
            ? (draft.world?.propInstances ?? []).filter((p) => p.locationId === activeLoc.locationId)
            : [];
          return (
            <ShotCameraPanel
              shot={shot}
              cast={draft.cast}
              locationProps={locProps}
              activeLocation={activeLoc}
              warnings={cameraValidation.warningsByShotId[shot.id] ?? []}
              onChangeCameraSpec={(nextCam) =>
                onChangeDraft(updateShotInScene(draft, scene.id, shot.id, { cameraSpec: nextCam }))
              }
            />
          );
        })()}

        {shot.planning && (
          <div>
            <button
              type="button"
              onClick={() =>
                setExpandedPlanningShotIds((prev) => ({
                  ...prev,
                  [shot.id]: !prev[shot.id],
                }))
              }
              className="text-[11px] font-medium text-[#E5B454] hover:text-[#F2BA59] cursor-pointer"
            >
              {showPlanning ? 'Sembunyikan Referensi Rencana P2' : 'Lihat Referensi Rencana P2'}
            </button>

            {showPlanning && (
              <div className="mt-1.5 rounded border border-[#26262E] bg-[#131318] p-2 grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-[#8C8B86]">
                {shot.planning.position && <div>Posisi: {shot.planning.position}</div>}
                {shot.planning.motion && <div>Gerakan: {shot.planning.motion}</div>}
                {shot.planning.expression && <div>Ekspresi: {shot.planning.expression}</div>}
                {shot.planning.gesture && <div>Gesture: {shot.planning.gesture}</div>}
                {shot.planning.camera && <div>Kamera: {shot.planning.camera}</div>}
                {shot.planning.interaction && <div>Interaksi: {shot.planning.interaction}</div>}
                {shot.planning.continuity && (
                  <div className="sm:col-span-2">Kontinuitas: {shot.planning.continuity}</div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      aria-label="Editor Storyboard"
      className="flex-1 min-h-0 bg-[#0E0E13] overflow-y-auto overflow-x-hidden px-3 sm:px-6 py-4 sm:py-6"
    >
      <div className="w-full max-w-2xl mx-auto space-y-3.5 pb-8">
        <div className="flex items-baseline justify-between gap-3 flex-wrap">
          <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#F8F7F4]">
            Storyboard
          </h1>
          <span className="font-mono text-[11px] text-[#E5B454]">
            Tahap P2.1–P2.6 · Impor &amp; Produksi 3D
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

        {/* Top P2.6 Automated Storyboard Import Panel (PDF embedded JSON / JSON + Template + Preflight + 6-Step Build) */}
        {onCommitBuiltStoryboardEpisode && (
          <StoryboardImportPanel
            activeEpisodeId={episodeId}
            episodes={episodes}
            resolutionCtx={resolutionCtx}
            onCommitEpisode={onCommitBuiltStoryboardEpisode}
            onStatusMessage={(notice, err) => {
              setStatusNotice(notice);
              setStatusError(err);
            }}
          />
        )}

        {/* Real P2.1-P2.4 Production Validation Summary */}
        <div className="rounded-xl border border-[#26262E] bg-[#131318] overflow-hidden">
          <button
            type="button"
            aria-expanded={validationOpen}
            onClick={() => setValidationOpen((v) => !v)}
            className="w-full min-h-[42px] px-3.5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#191920] cursor-pointer"
          >
            <div className="flex items-center gap-2 min-w-0">
              {validationOpen ? (
                <ChevronDown className="w-4 h-4 text-[#E5B454] shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#8C8B86] shrink-0" />
              )}
              <span
                className={`text-xs font-semibold truncate ${
                  combinedErrorCount > 0
                    ? 'text-[#F87171]'
                    : combinedWarningCount > 0
                    ? 'text-[#F2BA59]'
                    : 'text-[#4ADE80]'
                }`}
              >
                {combinedErrorCount > 0
                  ? `Validasi P2.1–P2.4: ${combinedErrorCount} error`
                  : combinedWarningCount > 0
                  ? `Validasi P2.1–P2.4: ${combinedWarningCount} peringatan`
                  : 'Validasi P2.1–P2.4: Siap'}
              </span>
            </div>
            <span className="font-mono text-[10px] text-[#8C8B86] shrink-0">
              {worldValidation.locationCount} lok · {cameraValidation.readyCount}/{totalShots} cam
              {validationReport.emptyShotCount > 0
                ? ` · ${validationReport.emptyShotCount} kosong`
                : ''}
            </span>
          </button>
          {validationOpen && (
            <div className="px-3.5 pb-3 pt-2 border-t border-[#26262E] bg-[#0E0E13] space-y-1.5 text-[11px]">
              {combinedErrorCount === 0 && combinedWarningCount === 0 ? (
                <p className="text-[#4ADE80]">
                  Tidak ada error atau peringatan pada cast, motion, ekspresi, dunia 3D, dan kamera.
                  {validationReport.emptyShotCount > 0
                    ? ` (${validationReport.emptyShotCount} shot lingkungan 0 aktor tetap valid.)`
                    : ''}
                </p>
              ) : (
                <>
                  {validationReport.issues
                    .filter((i) => i.severity !== 'info')
                    .map((issue, idx) => (
                      <div
                        key={`p_${issue.scope}_${issue.shotId ?? 'ep'}_${idx}`}
                        className={`rounded-lg border px-2.5 py-1.5 flex items-start gap-1.5 ${
                          issue.severity === 'error'
                            ? 'border-[#F87171]/45 bg-[#2A1215] text-[#F87171]'
                            : 'border-[#F2BA59]/45 bg-[#2A1D0D] text-[#F2BA59]'
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{issue.message}</span>
                      </div>
                    ))}
                  {worldValidation.issues
                    .filter((i) => i.severity !== 'info')
                    .map((issue, idx) => (
                      <div
                        key={`w_${issue.code}_${issue.instanceId ?? idx}`}
                        className={`rounded-lg border px-2.5 py-1.5 flex items-start gap-1.5 ${
                          issue.severity === 'error'
                            ? 'border-[#F87171]/45 bg-[#2A1215] text-[#F87171]'
                            : 'border-[#F2BA59]/45 bg-[#2A1D0D] text-[#F2BA59]'
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>
                          [{issue.code}] {issue.message}
                        </span>
                      </div>
                    ))}
                  {cameraValidation.warnings
                    .filter((w) => w.severity !== 'info')
                    .map((w, idx) => (
                      <div
                        key={`c_${w.code}_${w.shotId ?? idx}`}
                        className={`rounded-lg border px-2.5 py-1.5 flex items-start gap-1.5 ${
                          w.severity === 'error' || w.code === 'camera_blocked'
                            ? 'border-[#F87171]/45 bg-[#2A1215] text-[#F87171]'
                            : 'border-[#F2BA59]/45 bg-[#2A1D0D] text-[#F2BA59]'
                        }`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>
                          [{w.code}] {w.message}
                        </span>
                      </div>
                    ))}
                </>
              )}
            </div>
          )}
        </div>

        {/* Judul & Metadata Naskah (P1.6 Expanded, Clean Empty on Blank/Template) */}
        <div className="rounded-xl border border-[#26262E] bg-[#131318] overflow-hidden">
          <button
            type="button"
            onClick={() => setMetadataOpen((o) => !o)}
            aria-expanded={metadataOpen}
            className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#191920]"
          >
            <div className="flex items-center gap-2 min-w-0">
              {metadataOpen ? (
                <ChevronDown className="w-4 h-4 text-[#E5B454] shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#8C8B86] shrink-0" />
              )}
              <span className="text-xs font-semibold text-[#F8F7F4] truncate">
                Judul Episode &amp; Naskah Cerita
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#8C8B86] shrink-0">Auto Save</span>
          </button>

          {metadataOpen && (
            <div className="px-3.5 pb-3.5 pt-2 border-t border-[#26262E] space-y-2.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="storyboard-episode-title"
                    className="block font-semibold text-[#F8F7F4] mb-1"
                  >
                    Judul Episode
                  </label>
                  <input
                    id="storyboard-episode-title"
                    type="text"
                    value={draft.episodeTitle}
                    onChange={(e) => onChangeDraft({ ...draft, episodeTitle: e.target.value })}
                    placeholder="Judul cerita..."
                    maxLength={120}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] text-sm text-[#F4F3EF] placeholder:text-[#8C8B86] focus:outline-none focus:border-[#E5B454]"
                  />
                </div>
                <div>
                  <label
                    htmlFor="storyboard-episode-slug"
                    className="block font-semibold text-[#F8F7F4] mb-1"
                  >
                    Slug Episode
                  </label>
                  <input
                    id="storyboard-episode-slug"
                    type="text"
                    value={draft.slug ?? ''}
                    onChange={(e) => onChangeDraft({ ...draft, slug: e.target.value })}
                    placeholder="dunia-aneh-ep-01"
                    maxLength={80}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] font-mono text-xs text-[#F4F3EF] placeholder:text-[#8C8B86] focus:outline-none focus:border-[#E5B454]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 min-[375px]:grid-cols-3 gap-2">
                <div>
                  <label htmlFor="sb-genre" className="block text-[#8C8B86] mb-1">
                    Genre
                  </label>
                  <input
                    id="sb-genre"
                    type="text"
                    value={draft.genre ?? ''}
                    onChange={(e) => onChangeDraft({ ...draft, genre: e.target.value })}
                    placeholder="Komedi Absurd / Dunia Aneh"
                    className="w-full min-h-[40px] px-2.5 rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                  />
                </div>
                <div>
                  <label htmlFor="sb-lang" className="block text-[#8C8B86] mb-1">
                    Bahasa
                  </label>
                  <input
                    id="sb-lang"
                    type="text"
                    value={draft.language ?? 'id'}
                    onChange={(e) => onChangeDraft({ ...draft, language: e.target.value })}
                    placeholder="id"
                    className="w-full min-h-[40px] px-2.5 rounded-lg border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                  />
                </div>
                <div>
                  <label htmlFor="sb-target-dur" className="block text-[#8C8B86] mb-1">
                    Target Durasi (detik)
                  </label>
                  <input
                    id="sb-target-dur"
                    type="number"
                    min={0}
                    step={1}
                    value={draft.targetDurationSec ?? 0}
                    onChange={(e) =>
                      onChangeDraft({
                        ...draft,
                        targetDurationSec: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full min-h-[40px] px-2.5 rounded-lg border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="sb-hook" className="block font-semibold text-[#F8F7F4] mb-1">
                  Hook
                </label>
                <input
                  id="sb-hook"
                  type="text"
                  value={draft.hook ?? ''}
                  onChange={(e) => onChangeDraft({ ...draft, hook: e.target.value })}
                  placeholder='mis. "Di dunia ini, semua orang wajib menawar dengan teka-teki..."'
                  className="w-full min-h-[40px] px-3 rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] placeholder:text-[#8C8B86] focus:outline-none focus:border-[#E5B454]"
                />
              </div>

              <div>
                <label htmlFor="sb-premise" className="block font-semibold text-[#F8F7F4] mb-1">
                  Premis
                </label>
                <textarea
                  id="sb-premise"
                  rows={2}
                  value={draft.premise ?? ''}
                  onChange={(e) => onChangeDraft({ ...draft, premise: e.target.value })}
                  placeholder="Ringkasan konflik dinamis dan aturan dunia..."
                  className="w-full px-3 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] placeholder:text-[#8C8B86] resize-y focus:outline-none focus:border-[#E5B454]"
                />
              </div>

              <div>
                <label
                  htmlFor="storyboard-script-text"
                  className="block font-semibold text-[#F8F7F4] mb-1"
                >
                  Naskah Cerita / Narasi &amp; Dialog
                </label>
                <textarea
                  id="storyboard-script-text"
                  rows={3}
                  value={draft.scriptText}
                  onChange={(e) => onChangeDraft({ ...draft, scriptText: e.target.value })}
                  placeholder="Masukkan naskah cerita..."
                  className="w-full px-3 py-2.5 rounded-lg border border-[#26262E] bg-[#0E0E13] text-sm text-[#F4F3EF] placeholder:text-[#8C8B86] leading-relaxed resize-y focus:outline-none focus:border-[#E5B454]"
                />
              </div>
            </div>
          )}
        </div>

        {/* Impor / Ekspor JSON & Contoh Uji */}
        <div className="rounded-xl border border-[#26262E] bg-[#131318] overflow-hidden">
          <button
            type="button"
            onClick={() => setImportOpen((o) => !o)}
            aria-expanded={importOpen}
            className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#191920]"
          >
            <div className="flex items-center gap-2 min-w-0">
              {importOpen ? (
                <ChevronDown className="w-4 h-4 text-[#E5B454] shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#8C8B86] shrink-0" />
              )}
              <span className="text-xs font-semibold text-[#F8F7F4] truncate">
                Impor JSON | Ekspor JSON &amp; Contoh Uji
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#E5B454] shrink-0">P1.6 Aktif</span>
          </button>

          {importOpen && (
            <div className="px-3.5 pb-3.5 pt-2 border-t border-[#26262E] space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <label className="min-h-[44px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] hover:border-[#E5B454] text-xs font-semibold text-[#F4F3EF] inline-flex items-center justify-center gap-1.5 cursor-pointer">
                  <FileUp className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
                  <span className="truncate">Impor JSON</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleImportJsonFile(f);
                      e.target.value = '';
                    }}
                    className="sr-only"
                  />
                </label>

                <button
                  type="button"
                  disabled={!hasActiveEpisode || !onExportEpisodeJson}
                  onClick={() => {
                    onExportEpisodeJson?.();
                    setStatusNotice('Data storyboard & episode JSON diekspor.');
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] hover:border-[#E5B454] disabled:opacity-45 text-xs font-semibold text-[#F4F3EF] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Download className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
                  <span className="truncate">Ekspor JSON</span>
                </button>

                <button
                  type="button"
                  onClick={handleLoadSampleStoryboard}
                  className="min-h-[44px] px-3 py-2 rounded-lg bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Contoh Dunia Aneh</span>
                </button>
              </div>

              <p className="text-[11px] text-[#8C8B86] leading-relaxed">
                Untuk alur otomatis satu storyboard (PDF dengan payload JSON tertanam atau JSON v2 lengkap dengan preflight &amp; pembangun dunia), gunakan panel{' '}
                <span className="text-[#F4F3EF]">Impor Otomatis Storyboard</span> di bagian atas.
              </p>
            </div>
          )}
        </div>

        {/* Pemeran Episode (P1.3 Placement Preserved Below Naskah, Above Daftar Adegan) */}
        <div className="rounded-xl border border-[#26262E] bg-[#131318] overflow-hidden">
          <button
            type="button"
            onClick={() => setCastOpen((o) => !o)}
            aria-expanded={castOpen}
            className="w-full min-h-[46px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#191920]"
          >
            <div className="flex items-center gap-2 min-w-0">
              {castOpen ? (
                <ChevronDown className="w-4 h-4 text-[#E5B454] shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#8C8B86] shrink-0" />
              )}
              <Users className="w-4 h-4 text-[#E5B454] shrink-0" />
              <span className="font-display text-sm sm:text-base font-semibold text-[#F8F7F4] truncate">
                Pemeran Episode
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {(draft.dependencyManifest.unresolvedCount > 0 ||
                draft.dependencyManifest.conflictCount > 0) && (
                <span className="px-1.5 py-0.5 rounded bg-red-500/20 border border-[#F87171]/50 text-[10px] font-mono text-[#F87171]">
                  Perlu Cek
                </span>
              )}
              <span className="font-mono text-xs font-semibold tabular-nums text-[#E5B454]">
                {totalCast}
              </span>
            </div>
          </button>

          {castOpen && (
            <div className="px-3.5 pb-3.5 pt-2 border-t border-[#26262E] space-y-4">
              {draft.cast.length === 0 ? (
                <div className="py-5 text-center space-y-1.5">
                  <p className="text-sm font-medium text-[#8C8B86]">Belum ada pemeran episode</p>
                  <p className="text-xs text-[#8C8B86]">
                    Impor storyboard terstruktur atau tambah pemeran secara opsional tanpa mengubah koleksi Library.
                  </p>
                </div>
              ) : (
                <>
                  {permanentCast.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold tracking-wider uppercase text-[#8C8B86]">
                        KARAKTER PERMANEN
                      </div>
                      <div className="space-y-2">
                        {permanentCast.map(renderCastCard)}
                      </div>
                    </div>
                  )}

                  {npcCast.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold tracking-wider uppercase text-[#8C8B86]">
                        NPC KHUSUS EPISODE
                      </div>
                      <div className="space-y-2">
                        {npcCast.map(renderCastCard)}
                      </div>
                    </div>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => setAddCastOpen(true)}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-dashed border-[#E5B454]/55 bg-[#0E0E13] hover:bg-[#191920] text-xs font-semibold text-[#E5B454] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>+ Tambah Pemeran (opsional)</span>
              </button>
            </div>
          )}
        </div>

        {/* Daftar Adegan & Shot (Full P1.6 CRUD + 3D World Props + Click-to-Seek) */}
        <div className="rounded-xl border border-[#26262E] bg-[#131318] overflow-hidden">
          <button
            type="button"
            onClick={() => setScenesOpen((o) => !o)}
            aria-expanded={scenesOpen}
            className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#191920]"
          >
            <div className="flex items-center gap-2 min-w-0">
              {scenesOpen ? (
                <ChevronDown className="w-4 h-4 text-[#E5B454] shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#8C8B86] shrink-0" />
              )}
              <Film className="w-4 h-4 text-[#E5B454] shrink-0" />
              <span className="text-xs font-semibold text-[#F8F7F4] truncate">
                Daftar Adegan / Shot
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#8C8B86] shrink-0">
              {totalScenes} adegan · {totalShots} shot
            </span>
          </button>

          {scenesOpen && (
            <div className="border-t border-[#26262E] p-3.5 space-y-3">
              <button
                type="button"
                onClick={handleAddScene}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>+ Tambah Adegan</span>
              </button>

              {draft.scenes.length === 0 ? (
                <div className="px-4 py-6 text-center space-y-1.5 rounded-lg border border-[#26262E] bg-[#0E0E13]">
                  <p className="text-sm font-medium text-[#8C8B86]">Belum ada adegan</p>
                  <p className="text-xs text-[#8C8B86]">
                    Klik + Tambah Adegan atau impor storyboard JSON. Proyek kosong tidak membawa adegan dummy.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {draft.scenes.map((scene, scIdx) => {
                    const isEditingScene = Boolean(editingSceneIds[scene.id]);
                    const confirmDelScene = confirmDeleteSceneId === scene.id;

                    return (
                      <div
                        key={scene.id}
                        className="rounded-xl border border-[#26262E] bg-[#131318] p-3 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2 flex-wrap">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#F8F7F4] truncate">
                              {scene.order}. {scene.title}
                            </div>
                            <div className="text-[11px] font-mono text-[#8C8B86]">
                              {scene.startTimecode} · {scene.shots.length} shot · {scene.durationSec.toFixed(1)}s
                              {scene.location ? ` · ${scene.location}` : ''}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={scIdx === 0}
                              aria-label={`Pindah ${scene.title} ke atas`}
                              onClick={() => onChangeDraft(reorderSceneInStoryboard(draft, scene.id, 'up'))}
                              className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded border border-[#26262E] text-[#8C8B86] hover:text-[#F4F3EF] disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={scIdx === draft.scenes.length - 1}
                              aria-label={`Pindah ${scene.title} ke bawah`}
                              onClick={() => onChangeDraft(reorderSceneInStoryboard(draft, scene.id, 'down'))}
                              className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded border border-[#26262E] text-[#8C8B86] hover:text-[#F4F3EF] disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setEditingSceneIds((prev) => ({
                                  ...prev,
                                  [scene.id]: !prev[scene.id],
                                }))
                              }
                              className={`min-h-[30px] px-2 rounded border text-[11px] font-medium cursor-pointer ${
                                isEditingScene
                                  ? 'border-[#E5B454] bg-[#E5B454] text-[#0B0B0D]'
                                  : 'border-[#26262E] bg-[#0E0E13] text-[#F4F3EF] hover:border-[#E5B454]'
                              }`}
                            >
                              Edit Dunia
                            </button>
                            <button
                              type="button"
                              aria-label={`Duplikat ${scene.title}`}
                              onClick={() => {
                                const { nextDraft } = duplicateSceneInStoryboard(draft, scene.id);
                                onChangeDraft(nextDraft);
                                setStatusNotice(`Adegan "${scene.title}" diduplikat.`);
                              }}
                              className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded border border-[#26262E] text-[#8C8B86] hover:text-[#E5B454] cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Hapus ${scene.title}`}
                              onClick={() =>
                                setConfirmDeleteSceneId((prev) =>
                                  prev === scene.id ? null : scene.id
                                )
                              }
                              className="min-w-[30px] min-h-[30px] inline-flex items-center justify-center rounded border border-[#26262E] text-[#8C8B86] hover:text-[#F87171] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {confirmDelScene && (
                          <div className="rounded-lg border border-[#F87171]/45 bg-[#0E0E13] p-2.5 text-[11px] flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[#F4F3EF]">
                              Hapus "{scene.title}" beserta {scene.shots.length} shot di dalamnya?
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  onChangeDraft(removeSceneFromStoryboard(draft, scene.id));
                                  setConfirmDeleteSceneId(null);
                                  setStatusNotice(`Adegan "${scene.title}" dihapus.`);
                                }}
                                className="min-h-[32px] px-2.5 rounded bg-[#F87171] text-[#0B0B0D] font-semibold cursor-pointer"
                              >
                                Konfirmasi
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSceneId(null)}
                                className="min-h-[32px] px-2.5 rounded border border-[#26262E] text-[#F4F3EF] cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          </div>
                        )}

                        {isEditingScene && (
                          <div className="rounded-lg border border-[#E5B454]/35 bg-[#0E0E13] p-3 space-y-2.5 text-[11px]">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[#8C8B86] mb-1">Judul Adegan</label>
                                <input
                                  type="text"
                                  value={scene.title}
                                  onChange={(e) =>
                                    onChangeDraft(
                                      updateSceneInStoryboard(draft, scene.id, {
                                        title: e.target.value,
                                      })
                                    )
                                  }
                                  className="w-full min-h-[36px] px-2.5 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
                                />
                              </div>
                              <div>
                                <label className="block text-[#8C8B86] mb-1">Lokasi</label>
                                <input
                                  type="text"
                                  value={scene.location ?? ''}
                                  onChange={(e) =>
                                    onChangeDraft(
                                      updateSceneInStoryboard(draft, scene.id, {
                                        location: e.target.value,
                                      })
                                    )
                                  }
                                  placeholder="mis. Kios Pasar Tua"
                                  className="w-full min-h-[36px] px-2.5 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div>
                                <label className="block text-[#8C8B86] mb-1">Waktu</label>
                                <input
                                  type="text"
                                  value={scene.timeOfDay ?? ''}
                                  onChange={(e) =>
                                    onChangeDraft(
                                      updateSceneInStoryboard(draft, scene.id, {
                                        timeOfDay: e.target.value,
                                      })
                                    )
                                  }
                                  placeholder="Pagi / Sore / Malam"
                                  className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
                                />
                              </div>
                              <div>
                                <label className="block text-[#8C8B86] mb-1">Mood</label>
                                <input
                                  type="text"
                                  value={scene.mood ?? ''}
                                  onChange={(e) =>
                                    onChangeDraft(
                                      updateSceneInStoryboard(draft, scene.id, {
                                        mood: e.target.value,
                                      })
                                    )
                                  }
                                  placeholder="Santai / Misterius"
                                  className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
                                />
                              </div>
                              <div>
                                <label className="block text-[#8C8B86] mb-1">World Ref (unit cm)</label>
                                <input
                                  type="text"
                                  value={scene.world3DRef ?? ''}
                                  onChange={(e) =>
                                    onChangeDraft(
                                      updateSceneInStoryboard(draft, scene.id, {
                                        world3DRef: e.target.value,
                                      })
                                    )
                                  }
                                  placeholder="market_gate_cm"
                                  className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[#8C8B86] mb-1">Dimensi Pintu (cm)</label>
                                <input
                                  type="text"
                                  value={scene.doorDimensionsCm ?? ''}
                                  onChange={(e) =>
                                    onChangeDraft(
                                      updateSceneInStoryboard(draft, scene.id, {
                                        doorDimensionsCm: e.target.value,
                                      })
                                    )
                                  }
                                  placeholder="90 × 210 × 12 cm"
                                  className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
                                />
                              </div>
                              <div>
                                <label className="block text-[#8C8B86] mb-1">Denah / Koordinat (cm)</label>
                                <input
                                  type="text"
                                  value={scene.worldFloorplanNote ?? ''}
                                  onChange={(e) =>
                                    onChangeDraft(
                                      updateSceneInStoryboard(draft, scene.id, {
                                        worldFloorplanNote: e.target.value,
                                      })
                                    )
                                  }
                                  placeholder="Ruang 600 × 450 cm"
                                  className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-[#8C8B86] mb-1">Ringkasan &amp; Catatan Audio</label>
                              <input
                                type="text"
                                value={scene.summary ?? ''}
                                onChange={(e) =>
                                  onChangeDraft(
                                    updateSceneInStoryboard(draft, scene.id, {
                                      summary: e.target.value,
                                    })
                                  )
                                }
                                placeholder="Ringkasan adegan tanpa mengubah skala karakter..."
                                className="w-full min-h-[34px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
                              />
                            </div>

                            {/* World Props 3D Contract */}
                            <div className="space-y-1.5 pt-1 border-t border-[#26262E]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[#E5B454]">
                                  Properti Dunia 3D ({(scene.props ?? []).length})
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onChangeDraft(addWorldPropToScene(draft, scene.id))
                                  }
                                  className="min-h-[30px] px-2 rounded border border-[#E5B454]/50 text-[#E5B454] hover:bg-[#E5B454] hover:text-[#0B0B0D] font-semibold cursor-pointer"
                                >
                                  + Tambah Properti
                                </button>
                              </div>
                              {(scene.props ?? []).map((prop) => (
                                <div
                                  key={prop.id}
                                  className="rounded border border-[#26262E] bg-[#131318] p-2 space-y-1.5"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={prop.name}
                                      onChange={(e) =>
                                        onChangeDraft(
                                          updateWorldPropInScene(draft, scene.id, prop.id, {
                                            name: e.target.value,
                                          })
                                        )
                                      }
                                      placeholder="Nama properti"
                                      className="flex-1 min-h-[32px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                                    />
                                    <input
                                      type="text"
                                      value={prop.dimensionsCm ?? ''}
                                      onChange={(e) =>
                                        onChangeDraft(
                                          updateWorldPropInScene(draft, scene.id, prop.id, {
                                            dimensionsCm: e.target.value,
                                          })
                                        )
                                      }
                                      placeholder="Ukuran cm"
                                      className="w-28 min-h-[32px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onChangeDraft(
                                          removeWorldPropFromScene(draft, scene.id, prop.id)
                                        )
                                      }
                                      aria-label={`Hapus properti ${prop.name}`}
                                      className="min-w-[30px] min-h-[32px] inline-flex items-center justify-center rounded border border-[#26262E] text-[#8C8B86] hover:text-[#F87171] cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                                    <input
                                      type="text"
                                      value={prop.geometry}
                                      onChange={(e) =>
                                        onChangeDraft(
                                          updateWorldPropInScene(draft, scene.id, prop.id, {
                                            geometry: e.target.value,
                                          })
                                        )
                                      }
                                      placeholder="Geometri / Material"
                                      className="min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                                    />
                                    <input
                                      type="text"
                                      value={prop.positionCm ?? ''}
                                      onChange={(e) =>
                                        onChangeDraft(
                                          updateWorldPropInScene(draft, scene.id, prop.id, {
                                            positionCm: e.target.value,
                                          })
                                        )
                                      }
                                      placeholder="Posisi XYZ cm"
                                      className="min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] font-mono text-[#F4F3EF]"
                                    />
                                    <input
                                      type="text"
                                      value={prop.continuityRule ?? ''}
                                      onChange={(e) =>
                                        onChangeDraft(
                                          updateWorldPropInScene(draft, scene.id, prop.id, {
                                            continuityRule: e.target.value,
                                          })
                                        )
                                      }
                                      placeholder="Aturan kontinuitas"
                                      className="min-h-[30px] px-2 rounded border border-[#26262E] bg-[#0E0E13] text-[#F4F3EF]"
                                    />
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* P2.5 shared scene lighting bar (same scene.lightingSpec as Pemutar) */}
                        <div className="rounded-lg border border-[#26262E] bg-[#101016] px-2.5 py-2 flex flex-wrap items-end gap-2 text-[11px]">
                          <label className="flex-1 min-w-[140px]">
                            <span className="inline-flex items-center gap-1 text-[10px] text-[#E5B454] font-medium mb-1">
                              <Sun className="w-3 h-3" aria-hidden="true" />
                              Profil Visual Adegan (P2.5)
                            </span>
                            <select
                              aria-label={`Profil visual adegan ${scene.id}`}
                              value={scene.lightingSpec?.profileId ?? 'auto'}
                              onChange={(e) => {
                                const val = e.target.value as LightingMoodProfileId;
                                onChangeDraft(
                                  updateSceneInStoryboard(draft, scene.id, {
                                    lightingSpec: mergeLightingSpecPatch(scene.lightingSpec, {
                                      profileId: val === 'auto' ? undefined : val,
                                    }),
                                  })
                                );
                              }}
                              className="w-full min-h-[32px] px-2 rounded border border-[#26262E] bg-[#0B0B0F] text-[11px] text-[#F4F3EF]"
                            >
                              <option value="auto">Ikuti Episode / Otomatis</option>
                              {LIGHTING_MOOD_PROFILE_LIST.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="w-[88px] shrink-0">
                            <span className="block text-[10px] text-[#8C8B86] mb-1">Exposure</span>
                            <input
                              type="number"
                              aria-label={`Exposure adegan ${scene.id}`}
                              min={VISUAL_PARAM_RANGES.exposure.min}
                              max={VISUAL_PARAM_RANGES.exposure.max}
                              step={VISUAL_PARAM_RANGES.exposure.step}
                              value={scene.lightingSpec?.exposure ?? ''}
                              placeholder="Ikuti"
                              onChange={(e) => {
                                const raw = e.target.value.trim();
                                const num = raw === '' ? undefined : Number(raw);
                                onChangeDraft(
                                  updateSceneInStoryboard(draft, scene.id, {
                                    lightingSpec: mergeLightingSpecPatch(scene.lightingSpec, {
                                      exposure: num !== undefined && Number.isFinite(num) ? num : undefined,
                                    }),
                                  })
                                );
                              }}
                              className="w-full min-h-[32px] px-2 rounded border border-[#26262E] bg-[#0B0B0F] text-[11px] text-[#F4F3EF]"
                            />
                          </label>
                          {scene.lightingSpec && (
                            <button
                              type="button"
                              onClick={() =>
                                onChangeDraft(
                                  updateSceneInStoryboard(draft, scene.id, {
                                    lightingSpec: undefined,
                                  })
                                )
                              }
                              className="min-h-[32px] px-2 rounded border border-[#26262E] text-[10px] text-[#8C8B86] hover:text-[#E5B454] inline-flex items-center gap-1 cursor-pointer shrink-0"
                            >
                              <RotateCcw className="w-3 h-3" aria-hidden="true" />
                              Reset
                            </button>
                          )}
                        </div>

                        <SceneWorldPanel
                          episodeId={episodeId}
                          scene={scene}
                          world={draft.world}
                          worldIssues={worldValidation.issues}
                          onChangeWorld={(nextWorld) => onChangeDraft({ ...draft, world: nextWorld })}
                          onChangeSceneLocationId={(locationId) =>
                            onChangeDraft(updateSceneInStoryboard(draft, scene.id, { locationId }))
                          }
                          onNotice={(msg) => {
                            setStatusError(null);
                            setStatusNotice(msg);
                          }}
                          onError={(msg) => {
                            setStatusNotice(null);
                            setStatusError(msg);
                          }}
                        />

                        <div className="space-y-2">
                          {scene.shots.map((shot, sIdx) => renderShotCard(scene, shot, sIdx))}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleAddShot(scene.id)}
                          className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-dashed border-[#E5B454]/45 bg-[#0E0E13] hover:bg-[#191920] text-xs font-semibold text-[#E5B454] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>+ Tambah Shot ke {scene.title}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Cue Narasi & Dialog (Full P1.6 Cue CRUD) */}
        <div className="rounded-xl border border-[#26262E] bg-[#131318] overflow-hidden">
          <button
            type="button"
            onClick={() => setCuesOpen((o) => !o)}
            aria-expanded={cuesOpen}
            className="w-full min-h-[44px] px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[#191920]"
          >
            <div className="flex items-center gap-2 min-w-0">
              {cuesOpen ? (
                <ChevronDown className="w-4 h-4 text-[#E5B454] shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-[#8C8B86] shrink-0" />
              )}
              <MessageSquareText className="w-4 h-4 text-[#E5B454] shrink-0" />
              <span className="text-xs font-semibold text-[#F8F7F4] truncate">
                Daftar Cue Narasi &amp; Dialog
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#8C8B86] shrink-0">{totalCues} cue</span>
          </button>

          {cuesOpen && (
            <div className="border-t border-[#26262E] p-3.5 space-y-2.5">
              <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleAddCue('narration')}
                  className="min-h-[40px] px-3 rounded-lg bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Tambah Cue Narasi</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAddCue('dialogue')}
                  className="min-h-[40px] px-3 rounded-lg border border-[#26262E] bg-[#0E0E13] hover:border-[#E5B454] text-xs font-semibold text-[#F4F3EF] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 text-[#E5B454]" />
                  <span>+ Tambah Cue Dialog</span>
                </button>
              </div>

              {cuesList.length === 0 ? (
                <div className="py-5 text-center text-xs text-[#8C8B86] rounded-lg border border-[#26262E] bg-[#0E0E13]">
                  Belum ada cue narasi/dialog. Tambah cue untuk memetakan timing teks &amp; subtitle word-by-word.
                </div>
              ) : (
                <div className="space-y-2">
                  {cuesList.map((cue, cIdx) => {
                    const chunks = buildWordByWordSubtitleChunks(
                      cue.text,
                      draft.subtitleStyle ?? PERMANENT_SUBTITLE_STANDARD
                    );
                    const voMeta = cue.voAssetId ? audioMediaAssets[cue.voAssetId] : null;
                    return (
                      <div
                        key={cue.id}
                        className="rounded-lg border border-[#26262E] bg-[#0E0E13] p-2.5 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <select
                              value={cue.kind}
                              onChange={(e) =>
                                onChangeDraft(
                                  updateCueInStoryboard(draft, cue.id, {
                                    kind: e.target.value === 'dialogue' ? 'dialogue' : 'narration',
                                  })
                                )
                              }
                              aria-label="Jenis Cue"
                              className="min-h-[32px] px-2 rounded border border-[#26262E] bg-[#131318] text-[11px] font-semibold text-[#E5B454]"
                            >
                              <option value="narration">Narasi</option>
                              <option value="dialogue">Dialog</option>
                            </select>

                            <select
                              value={cue.speakerId}
                              onChange={(e) => {
                                const sid = e.target.value;
                                const spName =
                                  sid === 'narrator'
                                    ? 'Narator'
                                    : castById.get(sid)?.name ?? cue.speakerName;
                                onChangeDraft(
                                  updateCueInStoryboard(draft, cue.id, {
                                    speakerId: sid,
                                    speakerName: spName,
                                  })
                                );
                              }}
                              aria-label="Pembicara Cue"
                              className="min-h-[32px] px-2 rounded border border-[#26262E] bg-[#131318] text-[11px] text-[#F4F3EF]"
                            >
                              <option value="narrator">Narator</option>
                              {draft.cast.map((m) => (
                                <option key={m.castId} value={m.castId}>
                                  {m.name}
                                </option>
                              ))}
                            </select>

                            {voMeta && (
                              <span className="font-mono text-[10px] text-[#4ADE80]">
                                VO: {voMeta.fileName}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={cIdx === 0}
                              aria-label="Pindah cue ke atas"
                              onClick={() => onChangeDraft(reorderCueInStoryboard(draft, cue.id, 'up'))}
                              className="min-w-[28px] min-h-[28px] inline-flex items-center justify-center rounded border border-[#26262E] text-[#8C8B86] disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={cIdx === cuesList.length - 1}
                              aria-label="Pindah cue ke bawah"
                              onClick={() => onChangeDraft(reorderCueInStoryboard(draft, cue.id, 'down'))}
                              className="min-w-[28px] min-h-[28px] inline-flex items-center justify-center rounded border border-[#26262E] text-[#8C8B86] disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              aria-label="Hapus cue"
                              onClick={() => onChangeDraft(removeCueFromStoryboard(draft, cue.id))}
                              className="min-w-[28px] min-h-[28px] inline-flex items-center justify-center rounded border border-[#26262E] text-[#8C8B86] hover:text-[#F87171] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        <textarea
                          rows={2}
                          value={cue.text}
                          onChange={(e) =>
                            onChangeDraft(
                              updateCueInStoryboard(draft, cue.id, { text: e.target.value })
                            )
                          }
                          placeholder="Tulis teks narasi / dialog (edit teks tidak mengubah file audio)..."
                          className="w-full px-2.5 py-1.5 rounded border border-[#26262E] bg-[#131318] text-xs text-[#F4F3EF] resize-y"
                        />

                        <div className="grid grid-cols-3 gap-2 text-[11px]">
                          <div>
                            <label className="block text-[#8C8B86] mb-0.5">Mulai (s)</label>
                            <input
                              type="number"
                              min={0}
                              step={0.1}
                              value={cue.startSec}
                              onChange={(e) =>
                                onChangeDraft(
                                  updateCueInStoryboard(draft, cue.id, {
                                    startSec: Math.max(0, Number(e.target.value) || 0),
                                  })
                                )
                              }
                              className="w-full min-h-[32px] px-2 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
                            />
                          </div>
                          <div>
                            <label className="block text-[#8C8B86] mb-0.5">Selesai (s)</label>
                            <input
                              type="number"
                              min={0.1}
                              step={0.1}
                              value={cue.endSec}
                              onChange={(e) =>
                                onChangeDraft(
                                  updateCueInStoryboard(draft, cue.id, {
                                    endSec: Math.max(cue.startSec + 0.1, Number(e.target.value) || 0.2),
                                  })
                                )
                              }
                              className="w-full min-h-[32px] px-2 rounded border border-[#26262E] bg-[#131318] font-mono text-[#F4F3EF]"
                            />
                          </div>
                          <div>
                            <label className="block text-[#8C8B86] mb-0.5">Shot Terkait</label>
                            <select
                              value={cue.shotId ?? ''}
                              onChange={(e) => {
                                const sid = e.target.value || null;
                                const matchedShot = sid ? allShots.find((s) => s.id === sid) : null;
                                onChangeDraft(
                                  updateCueInStoryboard(draft, cue.id, {
                                    shotId: sid,
                                    sceneId: matchedShot?.sceneId ?? cue.sceneId ?? null,
                                  })
                                );
                              }}
                              className="w-full min-h-[32px] px-2 rounded border border-[#26262E] bg-[#131318] text-[#F4F3EF]"
                            >
                              <option value="">Tanpa shot spesifik</option>
                              {allShots.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.title}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {chunks.length > 0 && (
                          <div className="text-[10px] font-mono text-[#8C8B86] truncate">
                            Subtitle: {chunks.join(' → ')}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Totals */}
        <div className="rounded-xl border border-[#26262E] bg-[#131318] px-3.5 py-3 space-y-1.5 text-xs">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3.5 flex-wrap">
              <span className="font-semibold text-[#F8F7F4]">
                Pemeran: <span className="font-mono tabular-nums text-[#E5B454]">{totalCast}</span>
              </span>
              <span className="font-semibold text-[#F8F7F4]">
                Adegan: <span className="font-mono tabular-nums text-[#E5B454]">{totalScenes}</span>
              </span>
              <span className="font-semibold text-[#F8F7F4]">
                Shot: <span className="font-mono tabular-nums text-[#E5B454]">{totalShots}</span>
              </span>
              <span className="font-semibold text-[#F8F7F4]">
                Cue: <span className="font-mono tabular-nums text-[#E5B454]">{totalCues}</span>
              </span>
              <span className="font-semibold text-[#F8F7F4]">
                Durasi:{' '}
                <span className="font-mono tabular-nums text-[#E5B454]">
                  {formatTimecodeMs(totalDurationSec)}
                </span>
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#E5B454]">P1.6 · Tersimpan per Episode</span>
          </div>
          <p className="text-[11px] text-[#8C8B86]">
            Kontrak data kepala-kaki pemeran, dunia/properti cm, kamera &amp; lighting siap dipakai Tahap P2; render akhir &amp; sinkronisasi MP4 pada Tahap P3.
          </p>
        </div>
      </div>

      {/* Isolated 3D Preview / Edit / Source Detail Modal */}
      <EpisodeCastModal
        member={activeModalMember}
        mode={activeModalMode}
        onChangeMode={setActiveModalMode}
        onClose={() => setActiveModalCastId(null)}
        availableHairs={availableHairs}
        availableAccessories={availableAccessories}
        modularClothingItems={modularClothingItems}
        sourcePresets={presets}
        resolveHairAsset={resolveHairAsset}
        resolveClothingAsset={resolveClothingAsset}
        resolveAccessoryAsset={resolveAccessoryAsset}
        onSaveChanges={(payload) => {
          onSaveCastChanges(payload);
          setStatusNotice(
            `Perubahan lokal "${payload.name}" diterapkan ke seluruh shot terkait tanpa mengubah Character Library.`
          );
          setActiveModalCastId(null);
        }}
        onResetToBaseline={(castId) => {
          const restored = onResetCastToBaseline(castId);
          if (restored) {
            setStatusNotice(`"${restored.name}" dipulihkan ke baseline Storyboard.`);
          }
          return restored;
        }}
      />

      {/* Add Cast Member Modal */}
      <AddEpisodeCastModal
        open={addCastOpen}
        onClose={() => setAddCastOpen(false)}
        presets={presets}
        availableHairs={availableHairs}
        currentDraft={draft}
        resolutionCtx={resolutionCtx}
        onAddCastMember={(member, importedBinaries) => {
          onAddCastMember(member, importedBinaries);
          setStatusNotice(`Pemeran "${member.name}" ditambahkan ke daftar Pemeran Episode.`);
        }}
      />

      {/* Save NPC to Character Library Modal */}
      <SaveNpcToLibraryModal
        member={saveNpcMember}
        existingPresets={presets}
        onClose={() => setSaveNpcTargetId(null)}
        onConfirmSave={async (payload) => {
          const res = await onSaveNpcToLibrary(payload);
          if (res.ok) {
            setStatusNotice(
              res.message ||
                `NPC "${payload.targetName}" berhasil disalin ke Character Library (${res.savedId}).`
            );
          } else {
            setStatusError(res.error || 'Gagal menyimpan NPC ke Character Library.');
          }
          return res;
        }}
      />

      {/* Missing Source / Missing Asset Resolution Modal */}
      <ResolveCastIssueModal
        member={resolveIssueMember}
        presets={presets}
        availableHairs={availableHairs}
        onClose={() => setResolveIssueCastId(null)}
        onReplaceWithPreset={(castId, preset) => {
          onReplaceCastWithPreset(castId, preset);
          setStatusNotice(`Pemeran diganti dengan "${preset.name}" dari Library.`);
        }}
        onApplyMissingAssetFix={(castId, fix) => {
          onApplyMissingAssetFix(castId, fix);
          setStatusNotice('Aset pemeran diperbarui.');
        }}
      />
    </section>
  );
}
