#!/bin/sh
# Semua warga dari pustaka chalidade. Pakai: tools/chalidade/semua.sh <folder glb mentah>
# GLB mentahnya: node ambil.mjs <id...> dari https://github.com/chalidade/character-3d
set -e
R="$1"; O="node tools/chalidade/orang.ts $R"
$O asep=pemuda-komuter asep_kaos=pemuda asep_kemeja=pemuda-batik asep_denim=pemuda-ojol asep_putih=pemuda-koko &
$O asep_blazer=pemuda-surjan asep_proyek=pemuda-kuli dadang=bang-udin ujang=mandor-gino haji=bapak-koko &
$O cecep=anak-sd-cepak agus=anak-sd-poni jajang=pria-batik maman=bapak-petani yayan=copet-pria rizki=anak-sma &
wait
$O iwan=om-gun pardi=kakek-darmo dedi=preman-jalanan satpam=pak-hansip parkir=tukang-parkir ojol=pengemudi-ojol &
$O neng=mbak-hijab:wanita euis=bu-tini:wanita emak=ibu:wanita rina=karyawati:wanita siti=anak-sd-bob:wanita lilis=anak-sd-kuncir:wanita &
$O imas=ibu-belanja:wanita wulan=mbak-bergo:wanita lia=mbak-rambut-panjang:wanita santi=mbak-mustard:wanita jamu=mbak-jamu:wanita kopi=penjaga-kopi:wanita &
$O udin=dodi polisi=polisi-lalu-lintas pns=pegawai-negeri kuli=bapak-kuli jek=bang-jek &
wait
