# Kelengkapan data OSM: radius 500 m dari Masjid Agung Garut

Dibuat otomatis oleh `npm run data:map`. Sumber: overpass.private.coffee, diunduh 2026-12-29. Suntingan terbaru di area: 2026-12-25.

## Bangunan

| Hal | Jumlah |
|---|---|
| Bangunan dengan titik tengah di area main | 2424 |
| Punya tag `height` | 0 (0.0%) |
| Hanya punya `building:levels` | 3 (0.1%) |
| Tinggi perkiraan | 2421 (99.9%) |
| Punya nama | 30 (1.2%) |
| Tipe spesifik (bukan `building=yes`) | 57 (2.4%) |
| Punya `roof:shape` | 0 (0.0%) |
| Tapak menutupi area | 28.7% |
| Bentrok dengan titik jalan kendaraan | 0 |
| Dibuang (terlalu kecil atau kembar) | 2 |

| Tipe | Jumlah |
|---|---|
| yes | 2367 |
| house | 33 |
| office | 6 |
| hospital | 4 |
| train_station | 4 |
| mosque | 3 |
| retail | 3 |
| school | 3 |
| bank | 1 |

Kepadatan bangunan per arah (jumlah per hektare, persen lahan tertutup):

| Jarak | U | TL | T | TG | S | BD | B | BL |
|---|---|---|---|---|---|---|---|---|
| 0-250 m | 28/ha, 31% | 15/ha, 31% | 11/ha, 29% | 9/ha, 24% | 24/ha, 32% | 41/ha, 32% | 57/ha, 48% | 38/ha, 36% |
| 250-500 m | 27/ha, 37% | 14/ha, 28% | 8/ha, 29% | 12/ha, 11% | 26/ha, 25% | 36/ha, 25% | 70/ha, 27% | 62/ha, 35% |

## Jalan

142 ruas, 13.63 km. Bernama: 58 (40.8%). Lebar dari tag: 37 (26.1%), sisanya perkiraan per kelas.

| Kelas | Ruas | km |
|---|---|---|
| residential | 34 | 3.99 |
| service | 44 | 2.67 |
| tertiary | 22 | 2.64 |
| secondary | 24 | 2.19 |
| primary | 5 | 0.98 |
| living_street | 7 | 0.71 |
| footway | 5 | 0.26 |
| unclassified | 1 | 0.20 |

Nama jalan: Gang Babakan Adria, Gang Sagaranten, Haruman, Jalan Bank, Jalan Bayongbong-Garut, Jalan Cikuray, Jalan Cimanuk, Jalan Dewi Sartika, Jalan Guntur, Jalan Jenderal Ahmad Yani, Jalan Kabupaten, Jalan Kenanga, Jalan Kiansantang, Jalan Mawar, Jalan Muhamaddiyah, Jalan Pajajaran, Jalan Panji Wulung, Jalan Papandayan, Jalan Pembangunan, Jalan Pramuka, Jalan Ranggalawe, Jalan Siliwangi, Jalan Tangsi II, Jalan Veteran, Tangsi

## Pohon, air, lahan

| Hal | Jumlah |
|---|---|
| Pohon di area main | 0 |
| Badan air (kotak unduhan) | 23 |
| Taman/rumput/lapangan (kotak unduhan) | 11 |
| Sawah/kebun (kotak unduhan) | 2 |
| Plaza/parkir (kotak unduhan) | 5 |

## Landmark yang ditemukan berdasarkan nama

| Objek | Nama | Tag utama | x, z (m) |
|---|---|---|---|
| way/183527616 | Masjid Agung Garut | building=yes amenity=place_of_worship | -13, 0 |
| way/183531236 | Alun-Alun Garut | leisure=park | 65, 14 |
| way/184516185 | Pendopo | building=yes | 49, 142 |
| node/1939286388 | Babancong | amenity=shelter | 55, 69 |
| way/239262910 | Jalan Jenderal Ahmad Yani | highway=secondary | 533, -39 |
| way/620241798 | Jalan Jenderal Ahmad Yani | highway=secondary | 4, -42 |
| way/620241799 | Jalan Jenderal Ahmad Yani | highway=secondary | 63, -48 |
| way/620241801 | Jalan Jenderal Ahmad Yani | highway=secondary | -44, -47 |
| way/777664885 | Jalan Jenderal Ahmad Yani | highway=secondary | 332, -42 |
| way/821396564 | Jalan Jenderal Ahmad Yani | highway=secondary | 124, -47 |
| way/821396565 | Jalan Jenderal Ahmad Yani | highway=secondary | 123, -41 |
| way/1029951449 | Jalan Jenderal Ahmad Yani | highway=secondary | 433, -40 |

## Objek bermasalah

- Geometri tidak lengkap (terpotong kotak unduhan atau relasi rusak): tidak ada
- Kelas jalan yang dilewati: tidak ada
- Bangunan dibuang: way/444994990 (1.7 m2), way/445011974 (1.3 m2)
- Bangunan yang memuat titik jalan kendaraan: tidak ada
