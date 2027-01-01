# Keliling Garut

**Main di sini: https://asepirfans.github.io/keliling-garut/**

Kredit dan lisensi aset: [public/LISENSI.txt](public/LISENSI.txt). Aset 3D oleh chalidade, https://github.com/chalidade/character-3d (diubah). Peta © kontributor OpenStreetMap.

Simulator hidup 3D orang ketiga di Garut: seluruh Garut Kota dan Tarogong (6,3 x 5,9 km), lalu 17 km jalan raya lewat Leuweung Tiis dan Leles sampai Kadungora. Sekitar 34.000 bangunan dari OSM ditambah 40.000 rumah isian perkiraan, 450 km jalan, 64 jembatan, Sungai Cimanuk, lampu merah, dan gunungnya dari data geografis asli.

## Menjalankan

Butuh Node 22.18 atau lebih baru.

```bash
npm install
```
```bash
npm run dev
```

Semua data dan model sudah ikut di `public/`. Untuk HP satu Wi-Fi: `npm run dev -- --host`.

| Perintah | Fungsi |
|---|---|
| `npm test` | Tes proyeksi, OSM, terrain, geometri, kunci FPS, dan validasi WebGPU (Dawn) |
| `npm run build` | Cek tipe dan build ke `dist/` |
| `node tools/fetch-kota.ts` | Unduh petak OSM Garut Kota yang belum ada ke `data/raw/kota/` |
| `node tools/build-jalur.ts` | Susun ulang kota penuh dan jalur Kadungora ke `public/map/jalur.bin` |
| `npm run data:map` | Susun ulang peta dan isi jalan (`-- --tanpa-masker` lebih cepat) |

Parameter alamat: `?debug` panel debug, `?webgl` memaksa WebGL 2.

## Kontrol

| | Komputer | HP |
|---|---|---|
| Gerak | WASD, Shift lari | stik di sisi kiri, tombol Lari |
| Lihat | mouse (klik untuk mengunci kursor) | geser sisi kanan |
| Bicara, masuk pintu, pakai benda | E | Aksi |
| Naik / turun kendaraan | F | Naik |
| Peta besar, pasang tanda | M | Peta, lalu ketuk |
| Buka / tutup payung | U | Payung (muncul saat hujan) |
| Lompat | Spasi | Lompat |
| Duduk di kursi, bangku, undakan | C, atau E di dekatnya | Aksi |
| Terima pesanan ojol | Y | Terima |
| Pukul, tendang, tangkis | J atau klik kiri, K atau klik kanan, L | tombol muncul saat berkelahi |
| Rem, klakson | Spasi, H | Rem, Klakson |
| HP (kerja, catatan, setelan), foto | Tab, P | tombol di kanan atas |

## Isi permainan

- **Cerita 12 misi, tiga babak, sampai tamat** (`src/game/cerita.ts`, `src/game/malam.ts`, naskah di `suara.json`): tujuh hari sebelum warung Bapa disita Juragan Iwan. Lima kuitansi, satu pembocor, satu malam menyelinap, dan sahabat keenam. Tiga akhir berbeda. Hitungan harinya bagian dari cerita, bukan waktu nyata.
- **Ngantuk dan sakit** (`src/game/kantuk.ts`): 1 jam permainan = 1 menit nyata. Terjaga 15,5 jam mulai menguap, 18,5 jam ngantuk berat (lemas, kelopak menutup, setang meleng), 22 jam ambruk di pinggir jalan lalu bangun dikerubungi warga. Tidur di kasur, kopi, dan jamu memulihkan.
- **Keliling lima daerah** (`src/game/daerah.ts`): Alun-alun (dodol), Kadungora (bengkel, motor Bapa), Leles (domba), Tarogong (cukur Asgar), Sukaregang (jaket kulit). Tiap sahabat Bapa tinggal di satu daerah; letak persis lapaknya karangan permainan.
- **Buku Bapa** (`src/game/buku.ts`, tombol B): peta dan halaman tiap daerah dengan cap, foto, dan satu kejadian di jalan, dan jagoannya; penuh kalau 20/20.
- **Penca** (`src/game/silat.ts`, `fight.ts`): lima pelajaran dari Emak di alun-alun, ikut ketukan kendang lalu latih tanding. J J J, J J K, K K J, tangkis tepat waktu (Kelid), lalu K (Timpah). Nama geraknya dari istilah penca Sunda; kegunaannya karangan permainan.
- **Kubu, hormat, dan jagoan** (`src/game/jawara.ts`): tiap daerah punya kubu, nilai hormat, satu ilmu dari sahabat Bapa, dan satu jagoan dengan adu khasnya. Semua nama kubu dan jagoan rekaan.
- **Kamera dan cahaya sinema** (`src/game/sinema.ts`, `src/world/lensa.ts`): saat ngobrol, kamera pindah ke potret 85 mm yang mendekat pelan dengan getar tangan halus, latar lebur, 24 bingkai per detik. Film, kegiatan, dan mode foto memakai lensa dan cahaya yang sama: lampu utama lembut, cahaya tepi, pantulan tanah, dan bayangan kontak dari gambar kedalaman. Bisa dimatikan di Setelan. Ini pendekatan waktu nyata, bukan path tracing.
- **Tarung domba** (`src/game/tarung.ts` aturan murni, `gelanggang.ts` gambar dan kamera): pemain mengendalikan Si Jalu. Sundul, sabet, seruduk, tahan, kelit, empat jurus gabungan, tanduk bisa patah. Darah bisa dimatikan di Setelan. Keseimbangannya diuji dengan ratusan pertandingan otomatis di `tests/tarung.test.ts`.
- **Bengkel** (`src/game/bengkel.ts`): cat, kilap, corak, velg, knalpot, aksesori, lampu kolong, suspensi, klakson, mesin, rem, ban untuk motor, mobil, dan angkot; disimpan per kendaraan.
- **Apotek** (`src/game/obat.ts`): tiga Apotek Cageur (nama dan bangunannya karangan), kotak obat di HP, jeda minum 4 jam.
- **Tahan di HP** (`src/core/denyut.ts`, `lepas` di `core/assets.ts`): HP memakai WebGL 2; salinan gambar di memori dibuang setelah masuk GPU; halaman yang ditutup paksa dikenali saat dibuka lagi dan gambarnya dibatasi ke tingkat Ringan. Resolusi HP diatur `rasio` di `ui/settings.ts`.
- **Kuota** (`src/core/berkas.ts`, `tools/kemas.ts`): build memadatkan model dan peta lalu menulis daftar sidiknya ke index.html; berkas yang sudah diunduh disimpan di IndexedDB. Mode Hemat (bawaan di HP) memakai `audio/hemat`, mengunduh tokoh saat dibutuhkan, dan melewati tekstur halus.
- **Mendatar** (`src/ui/miring.ts`): HP tegak diminta diputar; kalau tidak bisa, permainan dijalankan di bingkai yang diputar 90 derajat.
- **Ringan** (`src/core/ringan.ts`): kualitas Otomatis mengukur FPS lalu naik-turun tujuh anak tangga. `?debug&auto` menyalakannya di mode uji.
- **Musik** (`src/core/music.ts`, `tools/audio/musik.py`): delapan lagu gubahan sendiri dari rekaman alat VCSL (CC0), dikeraskan dan dicerahkan untuk speaker HP; berganti menurut tempat, jam, dan kendaraan, melanjutkan dari letak terakhir. Kalau Web Audio gagal membaca berkasnya, dipakai elemen audio biasa.
- **Alur cerita** (`src/game/cerita.ts`, `film.ts`): film misi hanya diputar saat pemain sudah sampai dan menekan tombolnya, di tempat itu juga, lalu bersambung ke dialog. Antara dua misi pemain tidak dipindahkan; tiap sahabat menyebut siapa berikutnya, atau ada telepon yang memberi alasan. Yang akan dimainkan pemain tidak ditayangkan duluan.
- **Langkah dan perhatian** (`src/actor/actor.ts`, `perhatian.ts`): gaya jalan-lari bergeser bertahap, badan berputar dulu baru melaju, ujung kaki dikunci di tanah dan yang tertarik jauh melangkah, telapak mengikuti miringnya tanah, dan kepala melirik orang, kendaraan, serta keributan (`notice`). `tools/tutup.ts` membuang lapisan baju yang tertutup.
- **Orang hidup** (`src/actor/actor.ts`, `raut.ts`, `helai.ts`): napas di dada dan bahu, berat badan berpindah dengan telapak terkunci, mata melompat dulu lalu kepala menyusul, raut kecil yang tidak kembar kiri-kanan, rambut dan kain berayun susulan, pori kulit, dan helai rambut lepas untuk orang di depan kamera.
- **Jadwal harian** (`src/game/jadwal.ts`): belajar (05-10), cari uang (10-16), nongkrong (16-19), bebas (19-22), jam malam (22-05). Tidak wajib; empat blok beres dapat hadiah.
- **Usil dan hansip** (`src/game/usil.ts`, tombol X): petasan, mengagetkan orang dari belakang, kentongan, sandal hansip, ayam. Anak kecil dan orang tua tidak bisa dikagetkan. Dikejar: masuk bangunan atau ngumpet di tong; tertangkap: menyapu, denda, atau diantar pulang.
- **Perjalanan** (`src/game/perjalanan.ts`, tombol T): berangkat ke daerah jauh dengan motor sendiri atau angkot, lewat film pendek di gapura yang dilalui.
- **Kejadian di jalan** (`src/game/kejadian.ts`): orang nebeng, balap, jambret, hujan, domba menyeberang, dan tempat foto.
- **Menu jeda** (Esc): lanjut, setelan, ke halaman depan.
- **Film pembuka** (`src/game/film.ts`): tiap misi dibuka 3 adegan di tempat sungguhan, dengan tokoh, gerak kamera, dan judul animasi. Bisa dilewati; waktu dan rasa lapar berhenti selama film.
- **Tingkatan** (`TINGKAT` di `src/game/aksi.ts`): lima tingkat untuk Balapan, Kabur, Kejar Copet, Gaspol, dan Adu Domba, lalu tanpa batas.
- **Memukul di atas motor** (`src/game/tebas.ts`): J tinju, K pakai barang (sapu, helm, lempar dodol), G ganti. Copet menendang balik dengan aba-aba.
- **Tabrakan** (`src/game/tabrak.ts`): bodi penyok di titik benturan (sampai empat penyok, dihitung di GPU), serpihan, asap, pengendara terpental. Diperbaiki di bengkel Mang Ujang.
- **Spion** (`src/vehicle/spion.ts`): kaca kiri dan kanan digambar bergantian dari letak kacanya. V atau tombol Kemudi memindahkan kamera ke mata pengendara.
- **Angkot sebagai penumpang** (`src/game/ride.ts`): cegat dari tepi jalan raya mana pun; di Leles dan Kadungora yang lewat nomor 10 ke Terminal Guntur.
- **Musik** (`tools/audio/musik.py`): gubahan sendiri, melodi pentatonis di atas akor mayor, sampel VCSL (CC0).
- **Permainan khas Garut** (`src/game/kriya.ts`, tombolnya `src/ui/alat.ts`, tempatnya `src/world/sentra.ts`): tiap permainan punya tombol sendiri untuk papan ketik, mouse, dan sentuh. Dodol: putar dayung, jaga api, masukkan bahan. Cukur: semprot, mesin, gunting, silet, empat sisi kepala. Domba: mundur, seruduk, pasang tanduk, elus. Kulit: raba, cium, tekuk. Dodol, cukur, dan domba bisa diulang untuk upah. Letak pamidangan, kandang, dan lapaknya karangan permainan. Bagian bahasa Sunda perlu diperiksa penutur asli.
- **HP** (`src/ui/hp.ts`): pesan, telepon, browser, peta, kamera, galeri, Garutgram, dompet, kerja, misi, musik, cuaca, catatan, permainan kecil, kalkulator, setelan. Di halaman claude.ai, pesan dibalas Claude sebagai tokohnya dan browser mencari di web asli. Di tempat lain balasannya dari daftar bawaan (`src/game/otak.ts`).
- **Ciplaz Garut** (`src/world/mall.ts`, ruangannya di `src/game/rooms.ts`): atrium, Ramayana, Robinson, bioskop, mesin capit. Toserba Yogya dan Super Indo juga bisa dimasuki.
- **Warga**: sampai 136 orang di preset tinggi. Yang dekat aktor penuh, sisanya satu kali gambar (`src/city/distant.ts`).
- **Berkelahi, pinjam motor parkir, duduk, lompat, naik tangga** (`src/game/fight.ts`, `borrow.ts`, `seats.ts`).
- **Aksi** (`src/game/aksi.ts`, `pembalap.ts`): turbo dan combo gaya bebas (nyalip mepet, loncat, lawan arah), 16 papan loncat, 5 balapan di jalan asli, patroli yang mengejar pelanggar (1-3 bintang), dan copet yang kabur. Lawan memakai fisika motor yang sama dengan pemain. Nama lawan dan lintasannya rekaan.
- **Efek gambar** (`src/world/gerak.ts`, `look.ts`, `bayangan.ts`, `langitfoto.ts`, `butir.ts`, `air.ts`): langit dari foto HDRI yang mataharinya disejajarkan dengan matahari game dan ikut menerangi kota, bayangan yang melebar makin jauh dari bendanya, pantulan layar di jalan basah, genangan, sungai, dan lantai ruangan, blur gerak saat ngebut, cipratan dan debu roda, daun dan kain tembus cahaya, AO, bloom, dan color grade. Rendah: tanpa bayangan matahari, AO, dan bloom.
- **Penunjuk jalan** (`src/city/arah.ts`, `src/world/guide.ts`): saat jalan kaki cukup ikon tujuan di peta kecil dan penanda di tempatnya; garis rute tampil saat berkendara, atau 9 detik sesudah tombol Rute (N) ditekan (bisa diubah di Setelan). Rutenya ditempel ke ruas jalan, patuh satu arah, dipegang sampai pemain keluar jalur; tampil sebagai kotak belok, pita biru di aspal, panah di belokan, dan garis di peta.
- **Perlengkapan jalan** (`src/world/jalanan.ts`): jembatan berpagar, sungai, lampu merah yang dipatuhi kendaraan, pulau bundaran, rel, dan papan nama jalan asli.
- **Jalan lega** (`tools/lega.ts`): rumah OSM yang menimpa badan jalan digeser sampai 3,3 m, dipotong setepi jalan, atau dibuang; `tests/lega.test.ts` menjaga hasilnya.
- **Kampung isian** (`tools/kampung.ts`): poligon `landuse=residential` yang rumahnya belum digambar di OSM diisi deretan rumah PERKIRAAN mengikuti jalan terdekat. Letak dan bentuk tiap rumah bukan data nyata.
- **Suasana jalan** (`src/world/suasana.ts`): pohon peneduh, rak baju, motor berjejer, dan becak menurut pengamatan foto; letaknya perkiraan.
- **Luar pusat kota** (`src/world/luar.ts`, `singgah.ts`): tanah, sawah, hutan, dan aspal dimuat sambil jalan. Data OSM asli; gapura, pasar, alun-alun, dan pom bensin di sana bentuknya perkiraan.
- **Ojol** (`src/game/ojol.ts`): penumpang, makanan, dan paket, dinilai bintang. **Angkot** (`src/game/angkot.ts`): trayek 10 Garut-Leles-Kadungora dan 03 kota, penumpang melambai dan minta kiri. Angkot juga bisa dinaiki dari halte.
- **Kegiatan dengan benda sungguhan** (`src/actor/laku.ts`, `barang.ts`, `src/game/kegiatan.ts`): masak, makan, minum, jajan, sikat gigi dan cuci muka, nonton TV, gitar, laptop, tidur. Penjual, pelanggan, tukang sapu, montir, dan anak-anak main bola juga.
- **Obrolan** (`src/game/obrolan.ts`): menurut tempat, jam, cuaca, baju, dan cerita; tebak-tebakan, traktir, foto bareng, dan warga yang mengobrol sesama mereka.
- **Tantangan harian** (`src/game/harian.ts`) dan 12 domba emas tersembunyi (`src/game/domba.ts`).
- **Kerja lain**: antar dodol, kurir kilat, usaha sendiri. Ada juga delman, rumah, toko, masjid, stasiun, dan pendopo yang bisa dimasuki.
- **Orang** (`tools/chalidade/`, `src/actor/`): 31 warga dan 7 baju Asep dari pustaka chalidade/character-3d (gratis dan boleh komersial dengan kredit; asetnya tidak boleh dijual ulang). Kulitnya dipasang ke rangka game dengan matriks ikat baru, jadi gerak lama dan gerak aslinya sama-sama bisa dipakai. Buat ulang: `semua.sh`, `gerak.ts`, `benda.sh`, lalu `node tools/jauh.ts public/models public/models/jauh.bin`.
- **Tampilan orang** (`src/core/materials.ts`, `src/actor/raut.ts`): cahaya merembes di kulit, tenunan kain, kilap rambut, kilau mata, dan 12 bentuk wajah, ditulis ulang untuk WebGPU dari `materials.js` dan `character.js` pustaka itu. Diam, jalan, lari, duduk, lompat, lambai, pukul, tendang, jatuh, dan bangun memakai klip aslinya; bicara, makan, tangga, dan main HP masih klip lama.
- **Mobil dan angkot** (`tools/chalidade/benda.ts mobil`): 9 bentuk; kaca bening untuk kendaraan yang dinaiki pemain, kaca film untuk yang lain; warna angkot mengikuti trayek Garut; pelat Z dengan nomor rekaan.
- **Warung dan lapak** (`benda.sh`, `src/world/suasana.ts`): gerobak dan tenda berbentuk menurut dagangannya; ±200 lapak bensin eceran, tambal ban, cukur, dan warkop di tepi jalan (letaknya perkiraan).
- **Hewan** (`src/world/satwa.ts`, `tools/chalidade/satwa.ts`): 8 jenis, semuanya satu kali gambar, posenya dibaca dari tekstur.
- **Mode seru** (`Aksi.play`): Balapan, Kabur dari Patroli, Kejar Copet, Gaspol 2 Menit; langsung dari halaman depan, dengan rekor.
- **Suara**: lima lagu laras degung dan efek suara. Sulih suara dicabut; ucapan warga tampil sebagai teks Sunda dan artinya.
- Lapar, haus, energi, segar, siang-malam (sehari 24 menit), hujan, mode foto, simpan otomatis.

## Dokumen

- [docs/rencana.md](docs/rencana.md): tahapan, struktur, keterbatasan
- [docs/aset.md](docs/aset.md): asal dan lisensi semua aset, cara membuat ulang
- [docs/aset-dibutuhkan.md](docs/aset-dibutuhkan.md): foto referensi yang masih ditunggu
- [docs/laporan-osm.md](docs/laporan-osm.md): kelengkapan data OSM
