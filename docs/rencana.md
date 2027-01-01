# Rencana

## Struktur folder

```
shared/     proyeksi, kisi tinggi, tipe data (dipakai alat, game, dan tes)
tools/      skrip build data: fetch-osm, build-terrain, build-map
data/raw/   unduhan mentah OSM; ubin terrain tidak masuk git
public/map/ data siap pakai untuk game
src/world/  terrain, tanah, bangunan, chunk, atmosfer
src/player/ pemain dan kamera
src/actor/  rangka, campuran animasi, IK, lapisan hidup
src/vehicle/ kendaraan dan pengendara
src/city/   lalu lintas, warga, perabot jalan
src/game/   misi, ekonomi, dialog, simpanan
src/ui/     HUD, pengaturan, panel debug
tests/      tes Vitest
docs/       laporan dan rencana
```
Pembuat aset: `tools/rocketbox`, `tools/vehicles`, `tools/props`, `tools/textures`; hasilnya di `public/models` dan `public/textures`.

## Tahapan

| Tahap | Keadaan |
|---|---|
| 1. Peta | selesai |
| 2. Pemain | selesai: Rapier, kamera orang ketiga, mocap, IK kaki dan tangan, motor dan mobil |
| 3. Landmark dan suasana | selesai: Masjid Agung, Babancong, Pendopo, alun-alun, dan stasiun dari foto acuan; interior belum ada |
| 4. Kehidupan kota | selesai: warga, lalu lintas, suara, dodol, ojek, angkot, foto, catatan. Delman belum ada |
| 5. Optimasi dan HP | anggaran terpenuhi di preset rendah; **belum diuji di HP sungguhan**, KTX2 belum dipakai |

## Isi permainan

- Cerita 9 bab (`CHAPTERS` di `src/game/life.ts`), nama baik 7 tingkat (`rank.ts`), buku 8 jajanan (`food.ts`), kartu pos 7 landmark, kurir kilat, tiga kejadian acak, usaha sendiri, dan bengkel.
- Peta besar: `src/ui/bigmap.ts`. Panah rute dan tiang cahaya: `src/world/guide.ts`.

## Penyimpangan dari rencana awal

- **WebP, bukan KTX2.** Memori tekstur masih di bawah 200 MB. KTX2 tetap layak ditambahkan kalau HP uji kehabisan memori.
- **Bayangan dinamis hanya di sekitar pemain**, preset rendah tanpa bayangan. Cahaya statis belum di-bake, kecuali noda dan oklusi pada tekstur dinding.
- **Rute terdekat digambar di peta mini** setelah alamat diketahui dari warga.

## Keputusan teknis Tahap 1

- **Jalan bukan mesh.** Jalan, trotoar, air, dan rumput disimpan sebagai masker jarak bertanda (0,5 m per piksel) yang dibaca shader tanah. Tidak ada jalan yang berkedip atau tenggelam di tanah, tanpa draw call tambahan, dan bisa dipakai lagi untuk aspal basah di Tahap 3.
- **Tanah selalu terpasang, bangunan per chunk 100 m.** Tanah hanya 4 mesh. Chunk bangunan dibuat paling banyak satu per frame dan di-`dispose()` saat jauh.
- **Pegunungan** memakai cincin segitiga yang makin besar menjauh; detail punggungan berasal dari peta normal. Lengkung bumi dan refraksi dihitung.
- **Elevasi kota dihaluskan** (sigma 40 m) karena DEM 30 m ikut merekam atap dan pohon. Koreksi terbesar 5,1 m. Akibatnya tebing sungai Cimanuk dan undakan kecil hilang.

## Rantai gambar akhir

`src/world/look.ts` mengatur bloom, oklusi sudut (GTAO), tone mapping, dan color grading. Ada tiga gaya warna (`natural` bawaan, `hangat`, `dingin`) dengan empat suasana masing-masing (`day`, `gold`, `night`, `rain`) yang dicampur menurut jam dan cuaca; ubah tabel `STYLES` untuk menyetelnya. Pemain bisa mengatur gaya, kepekatan, dan terang di HP. Preset rendah hanya memakai grading, tanpa bloom dan oklusi.

Matahari sengaja tidak pernah tepat di atas kepala supaya bayangan tetap panjang. Kerb hitam-putih dan marka jalan adalah dekorasi, bukan data OSM.

## Yang diperkirakan, bukan data

Tombol "Warnai tinggi perkiraan" di menu menunjukkan bangunannya langsung di game.

| Hal | Aturan |
|---|---|
| Tinggi bangunan | 3,2 m per lantai. Rumah 1; masjid, toko, sekolah, kantor 2; hotel, rumah sakit 3. `building=yes`: 2 lantai kalau di tepi jalan utama atau tapak > 500 m2, selain itu 1 |
| Bentuk atap | Limas untuk tapak persegi sampai 2 lantai dan < 500 m2, selain itu datar |
| Lebar jalan | Per kelas: primary 9 m, secondary 8, tertiary 7, residential 4,5, service 3,5, dan seterusnya |
| Lebar alur air tanpa tag | sungai 8 m, kanal 3 m, selokan 0,8-1 m |
| Warna dinding, atap, bentang alam | Netral dan sementara, bukan hasil pengamatan |

## Keterbatasan yang diketahui

- Pusat kota radius 500 m paling rinci. Seluruh kotak 6,3 x 5,9 km di sekitarnya memakai bangunan dan jalan OSM, lalu koridor 215 m sampai Kadungora (17 km). Di luar itu hanya bentang alam.
- **Lebar jalan sengaja dilebarkan** supaya enak dikendarai (jalan utama sampai 12,5 m); aslinya di OSM kebanyakan dua lajur. Letak, bentuk, nama, dan arah jalannya asli.
- Tinggi bangunan hampir semuanya taksiran: dari 32.483 bangunan di OSM hanya 22 yang mencantumkan jumlah lantai.
- Bentuk jembatan, tugu bundaran, Terminal Guntur, dan papan tempat umum adalah perkiraan; letaknya asli. Lebar Sungai Cimanuk ditaksir 22 m.
- Letak Leuweung Tiis adalah tafsiran: ruas berkelok hampir tanpa rumah di Desa Haruman, karena titiknya tidak ada di OSM. Bundaran Simpang Lima ada di OSM sebagai `Bunderan Simpang Lima` dan sudah masuk.
- Gapura kecamatan, lapak pasar, alun-alun, saung, dan pom bensin di luar kota adalah perkiraan bentuk; tarif angkot juga perkiraan.
- Sopir mobil tidak terlihat (kaca gelap).
- Pohon, tiang, warung, dan motor parkir adalah dekorasi hasil aturan (`tools/place.ts`), bukan data OSM.
- Jembatan belum ada; jalan mengikuti tanah.

## Gerak, kamera, dan hujan

- **Gerak:** `src/actor/motion.ts` membaca pose langsung dari rekaman (tanpa AnimationMixer), menyamakan fase jalan dan lari, dan menghaluskan pergantian dengan inersialisasi. `src/actor/actor.ts` mengunci telapak ke tanah selama kontak. Posisi dan laju ditentukan penggeraknya lewat pegas (`src/core/spring.ts`).
- **Kendaraan:** `src/vehicle/vehicle.ts`, model sepeda dengan batas cengkeraman ban; benturan diselesaikan sebagai impuls pada lingkaran-lingkaran di sepanjang bodi.
- **Warga:** `src/city/nav.ts`, kisi 0,5 m dan A*. Lalu lintas mengikuti jalur mulus dengan titik tiap 1 m (`src/city/traffic.ts`).
- **Tembus:** warga menghindari perabot lewat `src/world/solids.ts`; kerb punya tinggi pijakan untuk kaki dan roda; kendaraan didorong keluar dari benda padat di setiap langkah simulasi.
- **Kamera:** `src/player/camera.ts`. Kanopi dan terpal punya collider khusus kamera.
- **Hujan:** `src/world/shelter.ts` tahu semua atap dan kanopi. Tetes berhenti di sana, di badan pemain, atau di payung. Orang yang kehujanan basah bertahap lalu mengering; warga berpayung atau lari berteduh.
- **Kegiatan tangan:** `src/actor/laku.ts`. Letak bendanya ditentukan dulu, tangan mengikuti lewat IK, jari mengepal dari rekaman.
