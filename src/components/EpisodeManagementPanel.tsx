import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  FilePlus2,
  FolderArchive,
  LayoutTemplate,
  Pencil,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  formatTimecodeMs,
  type KiboverseEpisodeRecord,
} from '../types/productionLayout';
import type {
  EpisodeImportPreviewSummary,
  EpisodeSaveSyncState,
} from '../studio/episodeStorage';
import type { StagedEpisodeZipBundle } from '../studio/episodeZipBundle';

export interface PendingEpisodeJsonImport {
  kind: 'json';
  episode: KiboverseEpisodeRecord;
  preview: EpisodeImportPreviewSummary;
}

export interface PendingEpisodeZipImport {
  kind: 'zip';
  staged: StagedEpisodeZipBundle;
}

export type PendingEpisodeImport = PendingEpisodeJsonImport | PendingEpisodeZipImport;

interface EpisodeManagementPanelProps {
  activeEpisode: KiboverseEpisodeRecord | null;
  episodes: KiboverseEpisodeRecord[];
  saveState: EpisodeSaveSyncState;
  saveError: string | null;
  filePersistenceSupported: boolean | null;
  busy: boolean;
  notice: string | null;
  error: string | null;
  pendingImport: PendingEpisodeImport | null;
  onRetrySave: () => void;
  onCreateEpisode: (mode: 'blank_episode' | 'empty_template') => void;
  onDuplicateEpisode: (includeMediaBinaries: boolean) => Promise<void> | void;
  onRenameEpisode: (nextTitle: string, nextSlug: string) => void;
  onResetEpisode: () => void;
  onDeleteEpisode: () => Promise<void> | void;
  onExportEpisodeJson: () => void;
  onSelectImportJsonFile: (file: File) => Promise<void> | void;
  onExportEpisodeZip: () => Promise<void> | void;
  onSelectImportZipFile: (file: File) => Promise<void> | void;
  onConfirmImport: (mode: 'create_new' | 'overwrite_existing') => Promise<void> | void;
  onCancelImport: () => void;
}

export function EpisodeManagementPanel({
  activeEpisode,
  episodes,
  saveState,
  saveError,
  filePersistenceSupported,
  busy,
  notice,
  error,
  pendingImport,
  onRetrySave,
  onCreateEpisode,
  onDuplicateEpisode,
  onRenameEpisode,
  onResetEpisode,
  onDeleteEpisode,
  onExportEpisodeJson,
  onSelectImportJsonFile,
  onExportEpisodeZip,
  onSelectImportZipFile,
  onConfirmImport,
  onCancelImport,
}: EpisodeManagementPanelProps) {
  const [duplicateIncludeMedia, setDuplicateIncludeMedia] = useState(false);
  const [renamingOpen, setRenamingOpen] = useState(false);
  const [renameTitleInput, setRenameTitleInput] = useState('');
  const [renameSlugInput, setRenameSlugInput] = useState('');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const openRenameEditor = () => {
    if (!activeEpisode) return;
    setRenameTitleInput(activeEpisode.title);
    setRenameSlugInput(activeEpisode.slug);
    setConfirmResetOpen(false);
    setConfirmDeleteOpen(false);
    setRenamingOpen(true);
  };

  const renderStorageStatusLabel = () => {
    if (!activeEpisode) {
      return (
        <span className="font-mono text-[11px] text-[#8C8B86]">
          Belum ada episode aktif
        </span>
      );
    }
    if (saveState === 'saving') {
      return (
        <span className="font-mono text-[11px] text-[#E5B454]">
          Menyimpan...
        </span>
      );
    }
    if (saveState === 'error') {
      return (
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[#F87171]">
          <span>Gagal menyimpan</span>
          <button
            type="button"
            onClick={onRetrySave}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#F87171]/50 bg-red-500/15 hover:bg-red-500/25 text-[#F87171] cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Coba Lagi
          </button>
        </span>
      );
    }
    if (saveState === 'saved_source' && activeEpisode.sourcePersistence?.verified) {
      return (
        <span className="font-mono text-[11px] text-[#4ADE80]">
          Tersimpan source (terverifikasi) + lokal
        </span>
      );
    }
    return (
      <span className="font-mono text-[11px] text-[#F4F3EF]">
        Tersimpan lokal (IndexedDB)
        {filePersistenceSupported === false ? ' · Source read-only' : ''}
      </span>
    );
  };

  const activePreview = pendingImport
    ? pendingImport.kind === 'json'
      ? pendingImport.preview
      : pendingImport.staged.preview
    : null;

  return (
    <div className="px-3.5 py-3 border-t border-[#26262E] bg-[#0E0E13] space-y-3 text-xs">
      {/* Feedback Alerts */}
      {(error || saveError) && (
        <div
          role="alert"
          className="rounded-lg border border-[#F87171]/45 bg-red-500/15 px-3 py-2 text-[#F87171] flex items-start gap-2 leading-relaxed"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error || saveError}</span>
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="rounded-lg border border-[#4ADE80]/40 bg-emerald-500/15 px-3 py-2 text-[#4ADE80] flex items-start gap-2 leading-relaxed"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Honest Episode Persistence Status Strip */}
      <div className="rounded-lg border border-[#26262E] bg-[#131318] px-3 py-2 flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[#8C8B86]">
          Status ({episodes.length} episode)
        </span>
        {renderStorageStatusLabel()}
      </div>

      {/* Create New / Empty Template */}
      <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-1.5">
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setRenamingOpen(false);
            setConfirmResetOpen(false);
            setConfirmDeleteOpen(false);
            onCreateEpisode('blank_episode');
          }}
          className="min-h-[44px] px-3 py-2 rounded-lg bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] disabled:opacity-50 font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <FilePlus2 className="w-4 h-4 shrink-0" />
          <span>Episode Baru</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setRenamingOpen(false);
            setConfirmResetOpen(false);
            setConfirmDeleteOpen(false);
            onCreateEpisode('empty_template');
          }}
          className="min-h-[44px] px-3 py-2 rounded-lg border border-[#26262E] bg-[#131318] hover:border-[#E5B454] text-[#F4F3EF] disabled:opacity-50 font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <LayoutTemplate className="w-4 h-4 text-[#E5B454] shrink-0" />
          <span>Template Kosong</span>
        </button>
      </div>

      {/* Duplicate + Rename + Reset + Delete (requires active episode) */}
      <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="font-semibold text-[#F8F7F4] truncate">
            {activeEpisode ? `Aktif: ${activeEpisode.title}` : 'Belum ada episode aktif'}
          </span>
          {activeEpisode && (
            <span className="font-mono text-[10px] text-[#8C8B86] truncate">
              ID: {activeEpisode.episodeId}
            </span>
          )}
        </div>

        <label className="flex items-center gap-2 text-[11px] text-[#8C8B86] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={duplicateIncludeMedia}
            disabled={!activeEpisode || busy}
            onChange={(e) => setDuplicateIncludeMedia(e.target.checked)}
            className="w-4 h-4 accent-[#E5B454]"
          />
          <span>
            Salin file media (VO/BGM/SFX &amp; gambar) saat duplikat — default mati agar cue lama ditandai
          </span>
        </label>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!activeEpisode || busy}
            onClick={() => void onDuplicateEpisode(duplicateIncludeMedia)}
            className="min-h-[44px] px-2.5 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] hover:border-[#E5B454] text-[#F4F3EF] disabled:opacity-45 font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
            <span>Duplikat</span>
          </button>

          <button
            type="button"
            disabled={!activeEpisode || busy}
            onClick={openRenameEditor}
            className="min-h-[44px] px-2.5 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] hover:border-[#E5B454] text-[#F4F3EF] disabled:opacity-45 font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
            <span>Ubah Nama</span>
          </button>

          <button
            type="button"
            disabled={!activeEpisode || busy}
            onClick={() => {
              setRenamingOpen(false);
              setConfirmDeleteOpen(false);
              setConfirmResetOpen((v) => !v);
            }}
            className="min-h-[44px] px-2.5 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] hover:border-[#E5B454] text-[#F4F3EF] disabled:opacity-45 font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
            <span>Reset Episode</span>
          </button>

          <button
            type="button"
            disabled={!activeEpisode || busy}
            onClick={() => {
              setRenamingOpen(false);
              setConfirmResetOpen(false);
              setConfirmDeleteOpen((v) => !v);
            }}
            className="min-h-[44px] px-2.5 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] hover:border-[#F87171] text-[#F87171] disabled:opacity-45 font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" />
            <span>Hapus Episode</span>
          </button>
        </div>

        {/* Inline Rename Box */}
        {renamingOpen && activeEpisode && (
          <div className="rounded-lg border border-[#E5B454]/45 bg-[#0E0E13] p-2.5 space-y-2">
            <div className="text-[11px] font-semibold text-[#E5B454]">
              Ubah Nama &amp; Slug Episode (ID tetap aman)
            </div>
            <div className="space-y-1.5">
              <input
                type="text"
                value={renameTitleInput}
                onChange={(e) => setRenameTitleInput(e.target.value)}
                placeholder="Judul Episode"
                aria-label="Judul Episode Baru"
                maxLength={120}
                className="w-full min-h-[40px] px-2.5 py-1.5 rounded border border-[#26262E] bg-[#131318] text-xs text-[#F4F3EF] focus:outline-none focus:border-[#E5B454]"
              />
              <input
                type="text"
                value={renameSlugInput}
                onChange={(e) => setRenameSlugInput(e.target.value)}
                placeholder="slug-episode"
                aria-label="Slug Episode"
                maxLength={72}
                className="w-full min-h-[38px] px-2.5 py-1.5 rounded border border-[#26262E] bg-[#131318] font-mono text-[11px] text-[#8C8B86] focus:outline-none focus:border-[#E5B454]"
              />
            </div>
            <div className="flex items-center gap-1.5 justify-end">
              <button
                type="button"
                onClick={() => setRenamingOpen(false)}
                className="min-h-[36px] px-3 rounded border border-[#26262E] text-[#F4F3EF] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!renameTitleInput.trim()) return;
                  onRenameEpisode(renameTitleInput.trim(), renameSlugInput.trim());
                  setRenamingOpen(false);
                }}
                className="min-h-[36px] px-3 rounded bg-[#E5B454] text-[#0B0B0D] font-semibold cursor-pointer"
              >
                Simpan Nama
              </button>
            </div>
          </div>
        )}

        {/* Inline Reset Confirmation */}
        {confirmResetOpen && activeEpisode && (
          <div className="rounded-lg border border-[#E5B454]/45 bg-[#0E0E13] p-2.5 space-y-2">
            <div className="flex items-start gap-1.5 text-[11px] text-[#F4F3EF] leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-[#E5B454] shrink-0 mt-0.5" />
              <span>
                Pulihkan <span className="font-semibold">"{activeEpisode.title}"</span> ke snapshot awal episode ini? Karakter permanen (Kibo/Lumi), Character Library, dan episode lain tetap utuh tanpa Auto-Fit ulang.
              </span>
            </div>
            <div className="flex items-center gap-1.5 justify-end">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="min-h-[36px] px-3 rounded border border-[#26262E] text-[#F4F3EF] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetEpisode();
                  setConfirmResetOpen(false);
                }}
                className="min-h-[36px] px-3 rounded bg-[#E5B454] text-[#0B0B0D] font-semibold cursor-pointer"
              >
                Konfirmasi Reset
              </button>
            </div>
          </div>
        )}

        {/* Inline Delete Confirmation */}
        {confirmDeleteOpen && activeEpisode && (
          <div className="rounded-lg border border-[#F87171]/50 bg-red-500/10 p-2.5 space-y-2">
            <div className="flex items-start gap-1.5 text-[11px] text-[#F4F3EF] leading-relaxed">
              <AlertTriangle className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" />
              <span>
                Hapus permanen <span className="font-semibold">"{activeEpisode.title}"</span> beserta snapshot terkait? Tombstone dicatat agar episode tidak muncul kembali setelah reload. Character Library dan aset bersama tidak dihapus.
              </span>
            </div>
            <div className="flex items-center gap-1.5 justify-end">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="min-h-[36px] px-3 rounded border border-[#26262E] text-[#F4F3EF] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  void onDeleteEpisode();
                  setConfirmDeleteOpen(false);
                }}
                className="min-h-[36px] px-3 rounded bg-[#F87171] text-[#0B0B0D] font-semibold cursor-pointer"
              >
                Konfirmasi Hapus
              </button>
            </div>
          </div>
        )}
      </div>

      {/* JSON & ZIP Backup / Restore */}
      <div className="rounded-lg border border-[#26262E] bg-[#131318] p-2.5 space-y-2">
        <div className="text-[11px] font-semibold text-[#F8F7F4]">
          Cadangan Data (JSON) &amp; Paket Episode Penuh (ZIP)
        </div>
        <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!activeEpisode || busy}
            onClick={onExportEpisodeJson}
            className="min-h-[44px] px-2.5 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] hover:border-[#E5B454] text-[#F4F3EF] disabled:opacity-45 font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
            <span>Cadangkan JSON</span>
          </button>

          <label className="min-h-[44px] px-2.5 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] hover:border-[#E5B454] text-[#F4F3EF] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
            <span>Impor JSON</span>
            <input
              type="file"
              accept=".json,application/json"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void onSelectImportJsonFile(file);
                e.target.value = '';
              }}
              className="sr-only"
            />
          </label>

          <button
            type="button"
            disabled={!activeEpisode || busy}
            onClick={() => void onExportEpisodeZip()}
            className="min-h-[44px] px-2.5 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] hover:border-[#E5B454] text-[#F4F3EF] disabled:opacity-45 font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
            <span>Backup ZIP</span>
          </button>

          <label className="min-h-[44px] px-2.5 py-2 rounded-lg border border-[#26262E] bg-[#0E0E13] hover:border-[#E5B454] text-[#F4F3EF] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer">
            <FolderArchive className="w-3.5 h-3.5 text-[#E5B454] shrink-0" />
            <span>Restore ZIP</span>
            <input
              type="file"
              accept=".zip,application/zip"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void onSelectImportZipFile(file);
                e.target.value = '';
              }}
              className="sr-only"
            />
          </label>
        </div>
        <p className="text-[11px] text-[#8C8B86] leading-relaxed">
          JSON menyimpan struktur data &amp; referensi tanpa file biner. Backup ZIP menyertakan JSON, manifest SHA-256, aset GLB pemeran, file audio, dan gambar sampul.
        </p>
      </div>

      {/* Import Preview & Conflict Confirmation Card */}
      {pendingImport && activePreview && (
        <div
          role="dialog"
          aria-label="Preview & Konfirmasi Impor Episode"
          className="rounded-lg border border-[#E5B454] bg-[#131318] p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#E5B454]">
              Preview {pendingImport.kind === 'zip' ? 'Restore ZIP' : 'Impor JSON'} Episode
            </span>
            <span className="font-mono text-[10px] text-[#8C8B86]">
              Skema v{activePreview.schemaVersion}
            </span>
          </div>

          <div className="rounded border border-[#26262E] bg-[#0E0E13] p-2 space-y-1 text-[11px]">
            <div className="font-semibold text-[#F8F7F4]">{activePreview.title}</div>
            <div className="font-mono text-[#8C8B86]">
              ID: {activePreview.episodeId} · Durasi {formatTimecodeMs(activePreview.durationSec)}
            </div>
            <div className="text-[#F4F3EF]">
              {activePreview.castCount} pemeran · {activePreview.sceneCount} adegan ·{' '}
              {activePreview.shotCount} shot · {activePreview.cueCount} cue ·{' '}
              {pendingImport.kind === 'zip'
                ? `${pendingImport.staged.mediaBinaries.length} file media biner terverifikasi`
                : 'Tanpa file biner (JSON)'}
            </div>
          </div>

          {activePreview.conflictWithExisting && (
            <div className="rounded border border-[#F87171]/45 bg-red-500/15 px-2.5 py-2 text-[11px] text-[#F87171]">
              Konflik ID: episode <span className="font-semibold">"{activePreview.existingEpisodeTitle}"</span> sudah memakai ID <span className="font-mono">{activePreview.episodeId}</span>. Pilih impor sebagai episode baru atau konfirmasi penggantian.
            </div>
          )}

          {pendingImport.kind === 'zip' && pendingImport.staged.warnings.length > 0 && (
            <div className="rounded border border-[#E5B454]/40 bg-[#E5B454]/10 px-2.5 py-1.5 text-[11px] text-[#F2BA59]">
              {pendingImport.staged.warnings.join(' · ')}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={onCancelImport}
              className="min-h-[38px] px-3 rounded border border-[#26262E] text-[#F4F3EF] cursor-pointer"
            >
              Batal
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void onConfirmImport('create_new')}
              className="min-h-[38px] px-3 rounded bg-[#E5B454] text-[#0B0B0D] font-semibold cursor-pointer"
            >
              Impor sebagai Episode Baru
            </button>

            {activePreview.conflictWithExisting && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onConfirmImport('overwrite_existing')}
                className="min-h-[38px] px-3 rounded border border-[#F87171]/60 bg-red-500/20 text-[#F87171] font-semibold cursor-pointer"
              >
                Timpa Episode Ada
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
