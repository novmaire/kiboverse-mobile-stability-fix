import { useState } from 'react';
import {
  BookmarkCheck,
  Check,
  Copy,
  Download,
  Lock,
  Pencil,
  Plus,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  MODULAR_CATEGORY_META,
  type ModularCategory,
  type ModularLibraryItem,
} from '../studio/modularLibraryModels';

interface ModularCategoryLibraryBarProps {
  category: ModularCategory;
  items: ModularLibraryItem[];
  busy: boolean;
  allowQuickSaveCurrent?: boolean;
  onSaveCurrent?: (category: ModularCategory, name: string) => void;
  onApplyItem: (item: ModularLibraryItem) => void;
  onExportItemZip: (item: ModularLibraryItem) => void;
  onExportCollectionZip: (category: ModularCategory) => void;
  onImportCategoryZip: (category: ModularCategory, file: File) => void;
  onRenameItem: (item: ModularLibraryItem, nextName: string) => void;
  onDuplicateItem: (item: ModularLibraryItem) => void;
  onDeleteItem: (item: ModularLibraryItem) => void;
  onToggleLockItem: (item: ModularLibraryItem) => void;
  onCommitSourceItem: (item: ModularLibraryItem) => void;
}

export function ModularCategoryLibraryBar({
  category,
  items,
  busy,
  allowQuickSaveCurrent = true,
  onSaveCurrent,
  onApplyItem,
  onExportItemZip,
  onExportCollectionZip,
  onImportCategoryZip,
  onRenameItem,
  onDuplicateItem,
  onDeleteItem,
  onToggleLockItem,
  onCommitSourceItem,
}: ModularCategoryLibraryBarProps) {
  const meta = MODULAR_CATEGORY_META[category];
  const categoryItems = items.filter((item) => item.category === category);

  const [saveName, setSaveName] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmLockId, setConfirmLockId] = useState<string | null>(null);

  return (
    <section className="p-3 rounded-xl border border-[#26262E] bg-[#0E0E13] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h4 className="text-xs font-bold text-[#F8F7F4] truncate">{meta.label}</h4>
          <p className="text-[11px] text-[#8C8B86]">
            {categoryItems.length} item · Ekspor/Impor ZIP mandiri (impor tidak mengubah karakter aktif)
          </p>
        </div>
      </div>

      {/* Category Collection ZIP Export & Import */}
      <div className="grid grid-cols-1 min-[375px]:grid-cols-2 gap-1.5">
        <button
          type="button"
          disabled={busy || categoryItems.length === 0}
          onClick={() => onExportCollectionZip(category)}
          className="min-w-0 min-h-[44px] inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg text-[11px] font-semibold bg-[#131318] border border-[#26262E] text-[#F4F3EF] hover:border-[#E5B454] disabled:opacity-45 whitespace-nowrap cursor-pointer transition-colors"
        >
          <Download className="w-3 h-3 shrink-0 text-[#E5B454]" />
          <span className="truncate">Export Koleksi .zip</span>
        </button>

        <label className="min-w-0 min-h-[44px] inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg text-[11px] font-semibold bg-[#131318] border border-[#26262E] text-[#F4F3EF] hover:border-[#E5B454] whitespace-nowrap cursor-pointer transition-colors">
          <Upload className="w-3 h-3 shrink-0 text-[#E5B454]" />
          <span className="truncate">Import ke Library .zip</span>
          <input
            type="file"
            accept=".zip,application/zip"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportCategoryZip(category, f);
              e.target.value = '';
            }}
            className="sr-only"
          />
        </label>
      </div>

      {/* Quick Save Current Active Setting to Library */}
      {allowQuickSaveCurrent && onSaveCurrent && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = saveName.trim();
            if (!trimmed) return;
            onSaveCurrent(category, trimmed);
            setSaveName('');
            setSavedNotice(true);
            window.setTimeout(() => setSavedNotice(false), 1600);
          }}
          className="flex items-center gap-1.5"
        >
          <input
            type="text"
            value={saveName}
            onChange={(e) => setSaveName(e.target.value)}
            placeholder={`Simpan ${meta.singularLabel.toLowerCase()} aktif ke library...`}
            maxLength={36}
            className="flex-1 min-w-0 px-2.5 py-2 text-[11px] bg-[#131318] border border-[#26262E] rounded-lg text-[#F4F3EF] placeholder:text-[#8C8B86] focus:outline-none focus:border-[#E5B454]"
          />
          <button
            type="submit"
            disabled={!saveName.trim() || busy}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg text-[11px] font-semibold bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {savedNotice ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
            <span>{savedNotice ? 'Tersimpan' : 'Simpan'}</span>
          </button>
        </form>
      )}

      {/* Items List */}
      {categoryItems.length > 0 && (
        <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
          {categoryItems.map((item) => {
            const isRenaming = renamingId === item.id;
            const isConfirmDelete = confirmDeleteId === item.id;
            const isConfirmLock = confirmLockId === item.id;

            return (
              <div
                key={`${item.category}:${item.id}`}
                className="p-2 rounded-lg border border-[#26262E] bg-[#131318] space-y-1.5"
              >
                {isRenaming ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const trimmed = renameDraft.trim();
                      if (trimmed) onRenameItem(item, trimmed);
                      setRenamingId(null);
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      type="text"
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      maxLength={40}
                      autoFocus
                      className="flex-1 min-w-0 px-2 py-1 text-[11px] bg-[#0E0E13] border border-[#E5B454]/60 rounded text-[#F4F3EF] focus:outline-none focus:border-[#E5B454]"
                    />
                    <button
                      type="submit"
                      title="Simpan nama"
                      className="p-1.5 rounded bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] cursor-pointer"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title="Batal"
                      onClick={() => setRenamingId(null)}
                      className="p-1.5 rounded bg-[#0E0E13] border border-[#26262E] text-[#8C8B86] hover:text-[#F4F3EF] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-semibold text-[#F8F7F4] truncate">
                          {item.name}
                        </span>
                        {item.locked && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#E5B454] shrink-0">
                            <Lock className="w-2.5 h-2.5" />
                            Kunci
                          </span>
                        )}
                        {item.isPermanentSource && item.assetIntegrity?.verified !== false && (
                          <span className="inline-flex items-center text-[10px] font-semibold text-[#4ADE80] shrink-0">
                            Permanen Source
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[#8C8B86] truncate">
                        {item.source === 'builtin'
                          ? 'Bawaan'
                          : item.source === 'imported'
                          ? 'Impor ZIP'
                          : 'Tersimpan'}
                        {item.subtitle ? ` · ${item.subtitle}` : ''}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onApplyItem(item)}
                      className="px-2.5 py-1 rounded text-[10px] font-semibold bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                    >
                      Pakai
                    </button>
                  </div>
                )}

                {isConfirmDelete ? (
                  <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-[#F87171]/35">
                    <span className="text-[10px] font-medium text-[#F87171] truncate">
                      Hapus &ldquo;{item.name}&rdquo;?
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteItem(item);
                          setConfirmDeleteId(null);
                        }}
                        className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#F87171] text-[#0B0B0D] hover:bg-red-300 cursor-pointer"
                      >
                        Ya, Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-0.5 rounded text-[10px] font-medium bg-[#0E0E13] border border-[#26262E] text-[#F4F3EF] hover:border-[#E5B454] cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                ) : isConfirmLock ? (
                  <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-[#26262E]">
                    <span className="text-[10px] font-medium text-[#F4F3EF] truncate">
                      {item.locked ? 'Buka kunci item ini?' : 'Kunci item ini dari perubahan?'}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onToggleLockItem(item);
                          setConfirmLockId(null);
                        }}
                        className="px-2 py-0.5 rounded text-[10px] font-semibold bg-[#E5B454] text-[#0B0B0D] hover:bg-[#F2BA59] cursor-pointer"
                      >
                        {item.locked ? 'Ya, Buka' : 'Ya, Kunci'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmLockId(null)}
                        className="px-2 py-0.5 rounded text-[10px] font-medium bg-[#0E0E13] border border-[#26262E] text-[#F4F3EF] hover:border-[#E5B454] cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center flex-wrap gap-1 pt-0.5">
                    <button
                      type="button"
                      disabled={busy}
                      title="Export Item .zip"
                      onClick={() => onExportItemZip(item)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#0E0E13] border border-[#26262E] text-[#F4F3EF] hover:border-[#E5B454] cursor-pointer"
                    >
                      <Download className="w-2.5 h-2.5" />
                      <span>ZIP</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      title="Duplikat"
                      onClick={() => onDuplicateItem(item)}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#0E0E13] border border-[#26262E] text-[#F4F3EF] hover:border-[#E5B454] cursor-pointer"
                    >
                      <Copy className="w-2.5 h-2.5" />
                      <span>Duplikat</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      title={item.locked ? 'Buka Kunci' : 'Kunci Item'}
                      onClick={() => {
                        setConfirmLockId(item.id);
                        setConfirmDeleteId(null);
                      }}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#0E0E13] border border-[#26262E] text-[#F4F3EF] hover:border-[#E5B454] cursor-pointer"
                    >
                      {item.locked ? (
                        <Unlock className="w-2.5 h-2.5 text-[#E5B454]" />
                      ) : (
                        <Lock className="w-2.5 h-2.5" />
                      )}
                      <span>{item.locked ? 'Buka' : 'Kunci'}</span>
                    </button>

                    {!item.locked && (
                      <>
                        <button
                          type="button"
                          disabled={busy}
                          title="Ubah Nama"
                          onClick={() => {
                            setRenamingId(item.id);
                            setRenameDraft(item.name);
                            setConfirmDeleteId(null);
                            setConfirmLockId(null);
                          }}
                          className="p-1 rounded bg-[#0E0E13] border border-[#26262E] text-[#8C8B86] hover:text-[#F4F3EF] hover:border-[#E5B454] cursor-pointer"
                        >
                          <Pencil className="w-2.5 h-2.5" />
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          title="Simpan Permanen ke Source Code"
                          onClick={() => onCommitSourceItem(item)}
                          className="p-1 rounded bg-[#0E0E13] border border-[#26262E] text-[#E5B454] hover:border-[#E5B454] cursor-pointer"
                        >
                          <BookmarkCheck className="w-2.5 h-2.5" />
                        </button>

                        {item.source !== 'builtin' && (
                          <button
                            type="button"
                            disabled={busy}
                            title="Hapus Item"
                            onClick={() => {
                              setConfirmDeleteId(item.id);
                              setRenamingId(null);
                              setConfirmLockId(null);
                            }}
                            className="p-1 rounded bg-[#0E0E13] border border-[#26262E] text-[#8C8B86] hover:border-[#F87171] hover:text-[#F87171] cursor-pointer"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
