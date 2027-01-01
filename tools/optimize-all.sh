#!/bin/sh
# Pakai: tools/optimize-all.sh <hasil rocketbox> <hasil vehicles>
set -e
O="node tools/optimize.ts"
$O "$1/asep.glb" public/models/warga/asep.glb --tris 9000 --lod 2600 --tex 2560 --normal 1600 --quality 88
for c in haji ujang maman dadang jajang cecep neng euis siti emak rina lilis; do $O "$1/$c.glb" "public/models/warga/$c.glb" --tris 9000 --lod 1700 --tex 1280 --normal 800 --quality 86; done
# Baju ganti Asep: python tools/rocketbox/baju.py <hasil rocketbox> <hasil rocketbox> blazer=b_07 kaos=b_09 kemeja=b_14 denim=b_kayu putih=b_kantor proyek=b_proyek
for b in blazer kaos kemeja denim putih proyek; do $O "$1/asep_$b.glb" "public/models/warga/asep_$b.glb" --tris 9000 --lod 2600 --tex 2560 --normal 1600 --quality 88; done
for p in "$2"/perabot/*.glb; do $O "$p" "public/models/perabot/$(basename "$p")" --tris 3000 --tex 384 --normal 192 --quality 82; done
for s in m f; do $O "$1/gerak_$s.glb" "public/models/gerak_$s.glb"; cp "$1/gerak_$s.json" src/actor/; done
$O "$2/motor.glb" public/models/benda/motor.glb --tris 9000 --lod 1400 --tex 1024 --normal 512 --quality 84
for v in angkot mpv hatch pikap; do $O "$2/$v.glb" "public/models/benda/$v.glb" --tris 8000 --lod 1400 --tex 1024 --normal 512 --quality 84; done
