# Penyimpanan aset permanen

Profil editor berada di `src/studio/permanentCharacters.json`. Entri modular ada di
`src/studio/permanentLibrary.json`. File HTTP yang dirujuk keduanya berada di
`public/assets/`. File di `characters/<id>/` dan `library/<kategori>/<id>/`
mengikuti skema server. Jangan mengganti character.json editor dengan format ZIP.

## Paket portabel

`public/assets/catalog/index.json` versi 1 mencantumkan paket fisik mandiri.
Setiap entri memakai ID unik, nama, kategori dan jalur relatif terhadap catalog
untuk manifest, model, material dan thumbnail. Gunakan folder
`<kategori>/<id>/`. Kategori dapat diperluas ke npc, face, hair, clothing,
shoes, accessory, furniture, prop, vehicle, road, building dan environment.
Simpan dimensi XYZ dalam dimensionsCm (width, height, depth), dasar pengukuran
dan unitsPerCm. Untuk komponen yang menempel pada rig, dokumentasikan titik
ikat dan transform lokal di manifest. Referensi file di dalam manifest relatif
terhadap folder paket. Aset baru memerlukan entri katalog dan integrasi editor
sesuai tipenya. Katalog ini tidak membuat aset atau panel baru otomatis.

Dua paket karakter berasal dari Export Character Package P1.1 pada f088121.
Batas model meliputi rambut dan sepatu saat ekspor. Angka ini tidak mengubah
proporsi atau tinggi referensi rig. Sepatu berada di GLB rig. Tidak ada GLB
aksesori terpisah yang dideklarasikan oleh kedua ekspor. Jangan mengisi slot
null dengan model pengganti. Untuk impor ZIP, arsipkan isi folder ID sehingga
manifest.json dan character.json berada di akar ZIP. Gunakan Import (.zip / .json)
pada profil browser uji. Impor menambahkan entri baru ke library.

## Verifikasi setelah clone

Jalankan `npm ci`, `node tests/permanent-assets.mjs`, `npm run lint`,
`npm run build` dan `npm start`. Dari terminal lain jalankan
`node tests/production-assets.mjs` pada port 3000. Hash SHA-256 dalam
`tests/permanent-sha256.json` relatif terhadap public/assets. Saat menambahkan
aset, tinjau sumber dan perubahan file sebelum mencatat hash baru. Jangan
memperbarui checksum untuk menutupi kerusakan. Simpan semua file terkait
di Git, periksa commit remote dan verifikasi ulang pada clone bersih.
