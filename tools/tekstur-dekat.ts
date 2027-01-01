/** Tekstur resolusi tinggi untuk orang yang sedang dekat: node tools/tekstur-dekat.ts <masuk.glb> <keluar tanpa akhiran> */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import sharp from 'sharp';
const [input, out] = process.argv.slice(2), doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(input), m = doc.getRoot().listMaterials()[0];
await sharp(m.getBaseColorTexture()!.getImage()!).resize(1920, 768).webp({ quality: 84, alphaQuality: 90 }).toFile(`${out}.webp`);
await sharp(m.getNormalTexture()!.getImage()!).resize(1152, 461, { fit: 'fill' }).webp({ quality: 82 }).toFile(`${out}_n.webp`);
