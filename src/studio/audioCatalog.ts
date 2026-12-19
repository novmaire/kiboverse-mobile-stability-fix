export interface BgmGenreCatalogItem {
  id:
    | 'comedyLight'
    | 'comedyAbsurd'
    | 'sliceOfLife'
    | 'dramaLight'
    | 'romance'
    | 'mystery'
    | 'tension'
    | 'suspense'
    | 'surprise'
    | 'relaxedCheerful';
  label: string;
  moodNote: string;
  defaultVolume: number;
}

export const BGM_GENRE_CATALOG: BgmGenreCatalogItem[] = [
  {
    id: 'comedyLight',
    label: 'Komedi Ringan',
    moodNote: 'Ceria ringan, cocok untuk pembuka santai dan situasi lucu sehari-hari.',
    defaultVolume: 0.2,
  },
  {
    id: 'comedyAbsurd',
    label: 'Komedi Absurd',
    moodNote: 'Ritme jenaka tak terduga untuk premis aturan aneh dan reaksi kocak.',
    defaultVolume: 0.2,
  },
  {
    id: 'sliceOfLife',
    label: 'Kehidupan Sehari-hari',
    moodNote: 'Hangat dan akrab untuk dialog santai Kibo dan Lumi.',
    defaultVolume: 0.2,
  },
  {
    id: 'dramaLight',
    label: 'Drama Ringan',
    moodNote: 'Emosional halus tanpa terasa melodramatis.',
    defaultVolume: 0.2,
  },
  {
    id: 'romance',
    label: 'Romansa',
    moodNote: 'Lembut dan manis untuk momen kedekatan atau ketertarikan.',
    defaultVolume: 0.2,
  },
  {
    id: 'mystery',
    label: 'Misteri',
    moodNote: 'Penasaran dan penuh teka-teki untuk aturan tersembunyi.',
    defaultVolume: 0.2,
  },
  {
    id: 'tension',
    label: 'Ketegangan',
    moodNote: 'Tekanan meningkat sebelum keputusan penting diambil.',
    defaultVolume: 0.2,
  },
  {
    id: 'suspense',
    label: 'Suspense',
    moodNote: 'Ketegangan tertahan menjelang pengungkapan besar.',
    defaultVolume: 0.2,
  },
  {
    id: 'surprise',
    label: 'Kejutan / Sting',
    moodNote: 'Aksen cepat saat aturan berbalik atau plot twist muncul.',
    defaultVolume: 0.25,
  },
  {
    id: 'relaxedCheerful',
    label: 'Santai & Ceria',
    moodNote: 'Positif, ringan, dan nyaman untuk penutup episode.',
    defaultVolume: 0.2,
  },
];

export type SfxCategoryId =
  | 'karakter'
  | 'ruang_pintu'
  | 'digital_kerja'
  | 'makan_dapur'
  | 'luar_hujan';

export interface SfxCatalogEntry {
  id: string;
  categoryId: SfxCategoryId;
  categoryLabel: string;
  label: string;
}

export interface SfxCategoryGroup {
  id: SfxCategoryId;
  label: string;
  items: SfxCatalogEntry[];
}

export const SFX_CATEGORY_CATALOG: SfxCategoryGroup[] = [
  {
    id: 'karakter',
    label: 'Karakter',
    items: [
      { id: 'sfx_langkah_kaki', categoryId: 'karakter', categoryLabel: 'Karakter', label: 'Langkah Kaki' },
      { id: 'sfx_helaan_napas', categoryId: 'karakter', categoryLabel: 'Karakter', label: 'Helaan Napas' },
      { id: 'sfx_gemerincing_kunci', categoryId: 'karakter', categoryLabel: 'Karakter', label: 'Gemerincing Kunci' },
    ],
  },
  {
    id: 'ruang_pintu',
    label: 'Ruang & Pintu',
    items: [
      { id: 'sfx_pintu_dibuka', categoryId: 'ruang_pintu', categoryLabel: 'Ruang & Pintu', label: 'Pintu Dibuka' },
      { id: 'sfx_pintu_ditutup', categoryId: 'ruang_pintu', categoryLabel: 'Ruang & Pintu', label: 'Pintu Ditutup' },
      { id: 'sfx_ketukan_pintu', categoryId: 'ruang_pintu', categoryLabel: 'Ruang & Pintu', label: 'Ketukan Pintu' },
      { id: 'sfx_kursi_digeser', categoryId: 'ruang_pintu', categoryLabel: 'Ruang & Pintu', label: 'Kursi Digeser' },
      { id: 'sfx_tirai_dibuka', categoryId: 'ruang_pintu', categoryLabel: 'Ruang & Pintu', label: 'Tirai Dibuka' },
      { id: 'sfx_bel_lift', categoryId: 'ruang_pintu', categoryLabel: 'Ruang & Pintu', label: 'Bel Lift' },
      { id: 'sfx_sakelar_lampu', categoryId: 'ruang_pintu', categoryLabel: 'Ruang & Pintu', label: 'Sakelar Lampu' },
    ],
  },
  {
    id: 'digital_kerja',
    label: 'Digital & Kerja',
    items: [
      { id: 'sfx_notifikasi_chat', categoryId: 'digital_kerja', categoryLabel: 'Digital & Kerja', label: 'Notifikasi Chat' },
      { id: 'sfx_getar_ponsel', categoryId: 'digital_kerja', categoryLabel: 'Digital & Kerja', label: 'Getar Ponsel' },
      { id: 'sfx_ketik_ponsel', categoryId: 'digital_kerja', categoryLabel: 'Digital & Kerja', label: 'Ketik Ponsel' },
      { id: 'sfx_pesan_terkirim', categoryId: 'digital_kerja', categoryLabel: 'Digital & Kerja', label: 'Pesan Terkirim' },
      { id: 'sfx_buka_laptop', categoryId: 'digital_kerja', categoryLabel: 'Digital & Kerja', label: 'Buka Laptop' },
      { id: 'sfx_ketikan_keyboard', categoryId: 'digital_kerja', categoryLabel: 'Digital & Kerja', label: 'Ketikan Keyboard' },
      { id: 'sfx_map_diletakkan', categoryId: 'digital_kerja', categoryLabel: 'Digital & Kerja', label: 'Map Diletakkan' },
      { id: 'sfx_kertas_berdesir', categoryId: 'digital_kerja', categoryLabel: 'Digital & Kerja', label: 'Kertas Berdesir' },
      { id: 'sfx_meletakkan_barang', categoryId: 'digital_kerja', categoryLabel: 'Digital & Kerja', label: 'Meletakkan Barang' },
      { id: 'sfx_mesin_kasir', categoryId: 'digital_kerja', categoryLabel: 'Digital & Kerja', label: 'Mesin Kasir' },
      { id: 'sfx_bel_sekolah', categoryId: 'digital_kerja', categoryLabel: 'Digital & Kerja', label: 'Bel Sekolah' },
    ],
  },
  {
    id: 'makan_dapur',
    label: 'Makan & Dapur',
    items: [
      { id: 'sfx_dentingan_sendok', categoryId: 'makan_dapur', categoryLabel: 'Makan & Dapur', label: 'Dentingan Sendok' },
      { id: 'sfx_alat_makan', categoryId: 'makan_dapur', categoryLabel: 'Makan & Dapur', label: 'Alat Makan' },
      { id: 'sfx_meletakkan_piring', categoryId: 'makan_dapur', categoryLabel: 'Makan & Dapur', label: 'Meletakkan Piring' },
      { id: 'sfx_menuang_minuman', categoryId: 'makan_dapur', categoryLabel: 'Makan & Dapur', label: 'Menuang Minuman' },
    ],
  },
  {
    id: 'luar_hujan',
    label: 'Luar & Hujan',
    items: [
      { id: 'sfx_kendaraan_melintas', categoryId: 'luar_hujan', categoryLabel: 'Luar & Hujan', label: 'Kendaraan Melintas' },
      { id: 'sfx_klakson_ringan', categoryId: 'luar_hujan', categoryLabel: 'Luar & Hujan', label: 'Klakson Ringan' },
      { id: 'sfx_suara_hujan', categoryId: 'luar_hujan', categoryLabel: 'Luar & Hujan', label: 'Suara Hujan' },
      { id: 'sfx_tetesan_hujan', categoryId: 'luar_hujan', categoryLabel: 'Luar & Hujan', label: 'Tetesan Hujan' },
      { id: 'sfx_buka_payung', categoryId: 'luar_hujan', categoryLabel: 'Luar & Hujan', label: 'Buka Payung' },
      { id: 'sfx_kicau_burung_pagi', categoryId: 'luar_hujan', categoryLabel: 'Luar & Hujan', label: 'Kicau Burung Pagi' },
      { id: 'sfx_lonceng_pagi', categoryId: 'luar_hujan', categoryLabel: 'Luar & Hujan', label: 'Lonceng Pagi' },
    ],
  },
];

export const ALL_SFX_CATALOG_ITEMS: SfxCatalogEntry[] = SFX_CATEGORY_CATALOG.flatMap(
  (group) => group.items
);

export function getBgmGenreLabel(genreId: string): string {
  return BGM_GENRE_CATALOG.find((g) => g.id === genreId)?.label ?? genreId;
}

export function getSfxCatalogItem(catalogId: string | null | undefined): SfxCatalogEntry | null {
  if (!catalogId) return null;
  return ALL_SFX_CATALOG_ITEMS.find((item) => item.id === catalogId) ?? null;
}
