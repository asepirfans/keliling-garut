# Asal dan lisensi aset

| Aset | Sumber | Lisensi |
|---|---|---|
| Peta | © OpenStreetMap contributors | ODbL, atribusi wajib tampil |
| Elevasi | Terrain Tiles (Mapzen/Tilezen), AWS Open Data | atribusi sumber elevasi wajib disalin sebelum rilis |
| Badan, baju, dan gerak dasar 24 warga (mocap) | [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) | MIT, © 2020 Microsoft; teks lisensi di `public/LISENSI.txt` |
| Motor, angkot, MPV, hatchback, pikap | [katalog Mint](https://github.com/mintdotgg/free-3d-models), dibuat dengan AI oleh Mint | CC0 |
| Palem, domba, arena bermain, air mancur | katalog Mint, dibuat dengan AI oleh Mint | CC0 |
| Masjid Agung, Babancong, Pendopo, alun-alun, gerbang, Stasiun Garut | dimodelkan sendiri di `src/world/landmarks.ts`, fotonya hanya dilihat sebagai acuan | milik proyek |
| Langit siang, sore, mendung (kloofendal_48d_partly_cloudy, kloppenheim_06, overcast_soil; pure sky) dan butiran asphalt_04 | Poly Haven | CC0 |
| Tekstur dinding, genteng, aspal, conblock, rumput, kulit kayu | Poly Haven | CC0 |
| Payung, warung, gerobak, tiang, pohon, Babancong | dibuat di proyek ini (`tools/props`) | milik proyek |
| Suara | disintesis saat jalan (`src/core/audio.ts`) | milik proyek |

Nama dan cerita warga fiktif; badan Rocketbox adalah tokoh generik. Nama toko fiktif.
## Sumber landmark dan suasana (dibaca Desember 2026)

| Hal | Sumber | Catatan |
|---|---|---|
| Masjid Agung | [Wikipedia](https://id.wikipedia.org/wiki/Masjid_Agung_Garut), foto Commons 2025 | kubah hijau-kuning mengikuti foto 2025; ukuran perkiraan |
| Babancong | [GNFI](https://www.goodnewsfromindonesia.id/indonesiana/wisata/babancong-garut-bangunan-segi-delapan-yang-pernah-jadi-tempat-pidato-soekarno) | segi delapan, 8 pilar, relung lengkung, dua tangga di belakang |
| Alun-alun, gerbang, tribun | [Liputan6](https://www.liputan6.com/regional/read/4865467/menikmati-wajah-geulis-alun-alun-garut-senilai-rp127-miliar) | letak persis gerbang, tribun, dan tugu adalah perkiraan |
| Stasiun Garut | [Wikipedia](https://id.wikipedia.org/wiki/Stasiun_Garut) | logo KAI tidak dipakai |
| Jl. Ahmad Yani | [Radar Tasik](https://radartasik.id/2025/09/02/penataan-jalan-ahmad-yani-tahap-dua-dimulai-garut-siap-jadi-kota-yang-lebih-menarik-dan-nyaman/) | patung domba, air mancur, dan tulisan selamat datang; letaknya perkiraan |
| Warna dan nomor angkot | [Terminal Guntur, Wikipedia](https://id.wikipedia.org/wiki/Terminal_Guntur) | "Putih - X" dibaca atap putih, badan X |

## Pengamatan jalan dan suasana (31 Desember 2026)

Citra satelit dan foto pengunjung di Google Maps hanya DILIHAT untuk mengenali suasana; tidak ada gambar, tekstur, garis bangunan, atau model yang disalin. Foto 360 (Street View) tidak dapat dibuka dari mesin kerja: server ubinnya menjawab 403.

| Tempat | Yang diamati | Diterapkan |
|---|---|---|
| Permukiman Garut Kota | rumah sangat rapat, hampir semua beratap genteng miring merah-cokelat | `kampung.ts`, atap pelana di `buildings.ts` |
| Lahan di luar permukiman | sawah berpetak, bukan tanah kosong | `luar.ts` |
| Jl. Ahmad Yani (Mei 2020) | ruko 2-3 lantai, papan menjorok, rak baju, motor berjejer, becak; pohon besar di depan kantor | `buildings.ts`, `suasana.ts` |
| Alun-alun Garut (Juni 2026) | tribun putih bergaris warna, huruf merah di atasnya, beringin di belakang | `landmarks.ts`, `suasana.ts` |
| Bundaran Suci (Desember 2023) | bak hijau muda bertingkat, patung lidah api; papan sponsor sengaja tidak ditiru | `jalanan.ts` |
| Simpang Lima | huruf GARUT besar, G merah; tugu di belakangnya perkiraan | `jalanan.ts` |
| Alun-alun Tarogong (Oktober 2022) | tugu KOTA DODOL; merek sponsor tidak ditiru | `singgah.ts` |
| Alun-alun Leles (Desember 2023) | lapangan tanah dan gapura lengkung | `singgah.ts` |
| Toserba Yogya (Februari 2019), Garut Plaza (April 2024) | warna muka dan emperan bertiang kuning | `singgah.ts` |

Ruko di celah Jl. Ahmad Yani, Siliwangi, Cimanuk, Pramuka, Guntur, dan Bank adalah pengisi generik (`src/world/infill.ts`), bukan data OSM.
Model kendaraan simulator Webots sempat diperiksa dan tidak dipakai: lisensinya hanya untuk Webots.

## Tambahan: rumah, delman, musik, dan suara

| Aset | Asal | Lisensi | Catatan |
|---|---|---|---|
| 42 perabot (`models/perabot`) | Katalog Mint | CC0 | Dibuat dengan AI menurut katalognya; tekstur dikecilkan ke 384 px |
| Kuda | Rocketbox `Animals` | MIT | Langkahnya dihitung di `src/city/horse.ts`, bukan rekaman gerak |
| Kereta delman | Dibuat sendiri (`tools/props/delman.py`) | - | Bentuk umum delman, bukan tiruan satu kereta tertentu |
| Enam baju Asep | Kepala `Male_Adult_10` + badan avatar Rocketbox lain (`tools/rocketbox/baju.py`) | MIT | |
| Mang Maman | Rocketbox `Male_Adult_20` | MIT | Menggantikan `Construction_Male_08` |
| Musik | Gubahan sendiri (`tools/audio/musik.py`), rekaman alat VCSL | CC0 | Siter Dan Tranh dan suling recorder dipakai sebagai pendekatan kacapi dan suling Sunda, jadi warnanya tidak persis |
| Sulih suara | [Indonesian TTS Wikidepia](https://github.com/Wikidepia/indonesian-tts) v1.2, penutur Sunda dari OpenSLR 44 (`tools/audio/naskah.py`, `lafal.py`, `suara.py`, `pecah.py`) | **Pembuatnya melarang pemakaian komersial**; korpusnya CC BY-SA 4.0 | Sintetis. Lafal diperiksa dengan pengenal suara Whisper bahasa Sunda, belum oleh penutur asli |
| Logo dan ikon | Dibuat sendiri (`tools/logo/logo.py`), huruf Shrikhand | OFL | |

| Tabel langit (`map/langit.bin`) | `@takram/three-atmosphere` 0.19.1 (Three Geospatial), diringkas `tools/sky/langit.py` | MIT | Model hamburan Bruneton pada 717 m dpl. Paketnya sendiri tidak ikut di game, hanya tabel 256 KB |
| Spanduk pedagang | Digambar saat jalan (`src/world/banners.ts`), huruf Shrikhand | OFL | Tulisannya rekaan, sesuai jajanan yang dijual |

## Tambahan: wajah, gerak, dan mal

| Aset | Asal | Lisensi | Catatan |
|---|---|---|---|
| Kepala 24 orang | MakeHuman dan MPFB, dirakit di `tools/wajah` | CC0 | Tiap orang punya bentuk, kulit, rambut, dan umur sendiri; tidak meniru orang nyata |
| Naik turun tangga, lompat, pukul, tendang, jatuh, bangun | [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu), konversi BVH `una-dinosauria/cmu-mocap`, dipindah di `tools/gerak/gerak2.py` | bebas dipakai | "The database was created with funding from NSF EIA-0196217." |
| Ciplaz Garut | Tapak OSM way/184516195; isi dan penyewa utama dari [Wikipedia](https://id.wikipedia.org/wiki/Ciplaz_Garut) dan berita 2023-2024 | milik proyek | Muka gedung, warna, dan tata ruang adalah **perkiraan**: tidak ada foto acuan yang bisa dipakai |

## Alat yang ditimbang dan tidak dipakai

| Alat | Alasan |
|---|---|
| React Three Fiber, Drei, Ecctrl | Khusus React. Pemain, kamera, dan fisika sudah ada; pindah berarti menulis ulang tanpa hasil yang lebih real |
| TRELLIS.2, UniRig, img2threejs | Perlu GPU NVIDIA untuk membuat model, tidak ada di mesin kerja |
| Recast Navigation | Warga sudah berjalan tanpa menembus benda dengan petak 0,5 m dan A* |
| three-bvh-csg | Lubang jendela dikerjakan di shader (`carve` di `buildings.ts`), tanpa tambahan segitiga |
| three.quarks | Partikel dihitung di GPU (`src/world/air.ts`), jadi tidak perlu simulasi CPU tiap bingkai |
| Tone.js | Musik sudah jadi berkas; pemutarnya hanya butuh silang-pudar |
| Unity MCP, Godot AI | Mesin game lain |
| Blender MCP | Blender sudah dipakai lewat `bpy` tanpa layar |

Tata ruang di dalam bangunan adalah rekaan, termasuk masjid, stasiun, dan pendopo.

## Membuat ulang

1. Karakter dan gerak (butuh `pip install bpy pillow scipy`): unduh avatar dan animasi yang disebut di `tools/rocketbox/avatar.py` dan `anim.py`, lalu `python tools/rocketbox/avatar.py <Assets> <keluar>` dan `python tools/rocketbox/anim.py <Assets> <keluar>`. Tambah warga di tabel `CAST`.
   Kendaraan: unduh GLB dari katalog Mint, lalu `python tools/vehicles/build.py <mentah> <keluar>`.
2. Benda: `python tools/props/jalanan.py <keluar>`, `pohon.py` (butuh `pip install bpy`).
3. Tekstur: `python3 tools/textures/build.py <folder Poly Haven> public/textures`. Langit dan butiran aspal: `python3 tools/langit-foto/susun.py <folder hdr 2k> <folder asphalt_04 1k> public/textures`.
4. Kompres: `tools/optimize-all.sh <warga> <kendaraan>` atau `node tools/optimize.ts`.

## Tambahan: jalur Kadungora, kegiatan, dan gerak baru

| Aset | Sumber | Lisensi | Catatan |
|---|---|---|---|
| Jalan, bangunan, sawah, hutan, sungai Garut-Kadungora | OpenStreetMap, diunduh lewat API resmi ke `data/raw/jalur/`, disusun `tools/build-jalur.ts` | ODbL | jalur luar kota |
| Seluruh Garut Kota dan Tarogong: 31.549 bangunan, 429 km jalan, jembatan, sungai, lampu merah, bundaran, rel, nama jalan | OpenStreetMap, 36 petak lewat API resmi (`tools/fetch-kota.ts`) | ODbL | Data akun pemeta dibuang |
| Tinggi tanah kota kisi 10 m `map/mid.bin` | Terrain Tiles z14 (`tools/build-terrain.ts`) | domain publik/atribusi | Dihaluskan 40 m; alur Cimanuk dikeruk mengikuti garis OSM |
| Pohon jauh `textures/pohon.webp` | Potret dari model pohon game ini | sama dengan modelnya | Dipakai lebih dari 58 m |
| Gapura, pasar, alun-alun, saung, pom bensin | Dibuat di `src/world/singgah.ts` | milik proyek | **Perkiraan bentuk**; pom bensin sengaja tanpa merek |
| Piring, wajan, gelas, sate, sapu, dan 40-an benda lain | Dibuat dari kode di `src/actor/barang.ts` | milik proyek | |
| Siaran TV | Digambar dari kode di `src/world/acara.ts` | milik proyek | Acaranya fiktif |
| Lari, pukul, tendang, lompat baru | CMU mocap: 09_02, 16_35, 13_17, 13_41, 14_01, 15_13, 49_05, 135_01, 135_04 | bebas dipakai | `tools/gerak/gerak2.py` |
| Trayek angkot 10 Terminal Guntur-Leles-Kadungora dan warnanya | [Terminal Guntur](https://p2k.stekom.ac.id/ensiklopedia/Terminal_Guntur) | fakta | Titik berhenti dan tarif adalah perkiraan |

## Tekstur padat (KTX2)

Semua tekstur model dan permukaan kota disimpan sebagai KTX2 (Basis Universal ETC1S) supaya tetap padat di memori GPU; dibuat oleh `tools/ktx.ts` dengan `ktx2-encoder` (MIT). Bahan kota sebelum dipadatkan ada di `tools/tekstur/`. Pembukanya, `basis_transcoder` dari Basis Universal (Binomial LLC, Apache-2.0), ikut lewat paket three.js. Setelah menjalankan ulang `tools/optimize.ts`, `tools/chalidade/orang.ts`, atau `benda.ts`, jalankan `node tools/ktx.ts public`.

Rumah Udin, ekskavator, pagar, warung teras, kandang, dan pos ronda (`src/world/imah.ts`) karangan untuk cerita, di tanah kosong sebelah rumah Asep; bukan data OpenStreetMap. Tokoh Udin: model `dodi` dari pustaka chalidade.
