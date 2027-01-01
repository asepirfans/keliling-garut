#!/bin/sh
# Kendaraan dan gerobak dari pustaka chalidade. Pakai: tools/chalidade/benda.sh <folder glb mentah>
R="$1"; B=public/models/benda; T="node tools/chalidade/benda.ts"
$T motor $R/motor-matic-ramping.glb $B/motor_matic.glb 8000; $T motor $R/motor-sport.glb $B/motor_sport.glb 8000; $T motor $R/motor-patroli.glb $B/motor_patroli.glb 9000; $T motor $R/motor-bebek-harian.glb $B/motor_bebek.glb 8000
$T polos $R/becak.glb $B/becak.glb 4500; GEROBAK=1 $T polos $R/gerobak-nasgor.glb $B/gerobak_kayu.glb 3400
M="$T mobil"
$M $R/angkot-hijau.glb $B/angkot.glb 15000; $M $R/mobil-keluarga.glb $B/mobil_keluarga.glb 14000; $M $R/mobil-mpv-besar.glb $B/mobil_besar.glb 14000; $M $R/mobil-suv.glb $B/mobil_suv.glb 14000
$M $R/mobil-lcgc.glb $B/mobil_lcgc.glb 14000; $M $R/mobil-kotak.glb $B/mobil_kotak.glb 14000; $M $R/pikap-bak.glb $B/pikap_bak.glb 14000; $M $R/pikap-terpal.glb $B/pikap_terpal.glb 14000; $M $R/mobil-boks.glb $B/mobil_boks.glb 14000
GEROBAK=1 $T polos $R/gerobak-bakso-mie.glb $B/gerobak_bakso.glb 3200; GEROBAK=1 $T polos $R/gerobak-gorengan.glb $B/gerobak_goreng.glb 3200
$T polos $R/tenda-nasgor.glb $B/tenda_biru.glb 3300; $T polos $R/tenda-sate-padang.glb $B/tenda_kuning.glb 3300
$T polos $R/meja-bensin.glb $B/lapak_bensin.glb 3200; $T polos $R/tambal-ban-pohon.glb $B/lapak_ban.glb 3600; $T polos $R/pangkas-rambut-pohon.glb $B/lapak_cukur.glb 3600; $T polos $R/warkop-kayu.glb $B/lapak_warkop.glb 3500
