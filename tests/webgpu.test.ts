/**
 * Validasi WebGPU dengan Dawn (mesin WebGPU Chrome) tanpa GPU: semua shader dan pipeline material game dikompilasi
 * dan dicek aturannya. Ini tidak menilai gambar atau kecepatan, tetapi menangkap WGSL yang ditolak browser.
 */
import { coatMaterial } from '../src/city/horse.ts';
import type { Physics } from '../src/core/physics.ts';
import { ROOM, RoomBuild, furnitureMaterial } from '../src/world/room.ts';
import type { MapData } from '../shared/map-types.ts';
import { barang, uap } from '../src/actor/barang.ts';
import { cardOf } from '../src/city/models.ts';
import { Luar } from '../src/world/luar.ts';
import { Air } from '../src/world/air.ts';
import { readFileSync } from 'node:fs';
import { Distant } from '../src/city/distant.ts';
import { celebrate } from '../src/world/party.ts';
import type { Navigator } from '../src/city/arah.ts';
import { Guide } from '../src/world/guide.ts';
import { beforeAll, expect, it } from 'vitest';
import { create, globals } from 'webgpu';
import {
  Bone, BufferAttribute, Color, BufferGeometry, DataArrayTexture, DataTexture, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Mesh, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, RGFormat, Scene, Skeleton, SkinnedMesh, Texture, Uint16BufferAttribute, Vector3, WebGPURenderer,
} from 'three/webgpu';
import { Heightfield, Terrain } from '../shared/heightfield.ts';
import { humanMaterial, propMaterial, treeMaterial, vehicleMaterial } from '../src/core/materials.ts';
import type { World } from '../src/world/data.ts';

let errors: string[] = [];
let renderer: WebGPURenderer;

beforeAll(async () => {
  Object.assign(globalThis, globals);
  const gpu = create(process.env.DAWN ? process.env.DAWN.split(';') : ['backend=null']);
  Object.defineProperty(globalThis, 'navigator', { value: { gpu, userAgent: 'node' }, configurable: true });
  Object.assign(globalThis, { self: globalThis, requestAnimationFrame: (f: () => void) => setTimeout(f, 16), cancelAnimationFrame: clearTimeout });
  const adapter = (await gpu.requestAdapter())!;
  const device = await adapter.requestDevice({ requiredFeatures: [...adapter.features].filter((f) => f === 'core-features-and-limits' || f === 'float32-filterable') as GPUFeatureName[] });
  device.onuncapturederror = (e) => errors.push(e.error.message);
  let target: GPUTexture | null = null;
  const context = { configure: () => undefined, unconfigure: () => undefined, getCurrentTexture: () => (target ??= device.createTexture({ size: [64, 64], format: 'bgra8unorm', usage: 16 | 1 | 4 })) };
  const canvas = { getBoundingClientRect: () => ({ width: 64, height: 64 }), width: 64, height: 64, style: {}, getContext: () => context, addEventListener: () => undefined, removeEventListener: () => undefined, setAttribute: () => undefined };
  renderer = new WebGPURenderer({ canvas: canvas as unknown as HTMLCanvasElement, context: context as unknown as GPUCanvasContext, device, antialias: true, reversedDepthBuffer: true });
  const report = renderer.onError;
  renderer.onError = (info: Parameters<typeof report>[0]) => { errors.push(typeof info === 'string' ? info : JSON.stringify(info)); };
  await renderer.init();
  renderer.setSize(64, 64, false);
  renderer.shadowMap.enabled = true;
});

const flat = (n = 4): DataTexture => { const t = new DataTexture(new Uint8Array(n * n * 4).fill(160), n, n); t.needsUpdate = true; return t; };
const attr = (g: BufferGeometry, name: string, size: number): BufferGeometry => g.setAttribute(name, new BufferAttribute(new Float32Array(g.getAttribute('position').count * size).fill(0.5), size));

it('semua material game lolos validasi WebGPU', async () => {
  const scene = new Scene(), camera = new PerspectiveCamera(60, 1, 0.1, 45000);
  camera.position.set(0, 3, 8);
  const { Atmosphere } = await import('../src/world/atmosphere.ts');
  const { createGround } = await import('../src/world/ground.ts');
  const { cityMaterial } = await import('../src/world/buildings.ts');
  const { Look } = await import('../src/world/look.ts');
  const look = new Look(renderer, scene, camera), sky = new Atmosphere(scene);
  sky.setLamps(2);
  sky.headlight(new Vector3(0, 1, 0), 0);
  sky.setShadows(256, 20);
  sky.rain = 1;
  sky.raining = true;

  const grid = (half: number) => new Heightfield(new Int16Array(33 * 33), 33, half, 0.1);
  const array = () => { const t = new DataArrayTexture(new Uint8Array(4 * 4 * 24 * 4).fill(150), 4, 4, 24); t.generateMipmaps = true; t.needsUpdate = true; return t; };
  const surface = new DataTexture(new Uint8Array(32).fill(150), 4, 4, RGFormat);
  surface.needsUpdate = true;
  const city = { color: array(), detail: array() };
  scene.add(createGround({ terrain: new Terrain(grid(1000), grid(30720)), surface: surface as Texture, cover: flat(), city, map: { masks: { half: 512, range: 8 } } } as unknown as World));

  const put = (m: Mesh, x: number) => { m.position.set(x, 1, 0); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); };
  put(new Mesh(attr(attr(new PlaneGeometry(1, 1), 'info', 3), 'paint', 3), cityMaterial(city)), -2);
  const prop = () => attr(attr(attr(new PlaneGeometry(1, 1), 'tone', 4), 'surf', 2), 'flag', 2);
  put(new Mesh(prop(), propMaterial()), -1);
  put(new Mesh(prop(), propMaterial({ plain: true })), 0);
  const many = prop();
  many.setAttribute('paint', new InstancedBufferAttribute(new Float32Array(6).fill(0.5), 3));
  put(new InstancedMesh(many, propMaterial({ instancedTint: true }), 2), 1);
  put(new InstancedMesh(attr(new PlaneGeometry(1, 1), 'uv1', 2), treeMaterial(new MeshStandardMaterial({ map: flat() })), 2), 2);

  const car = () => { const g = attr(new PlaneGeometry(1, 1), 'uv1', 2); g.setAttribute('paint', new InstancedBufferAttribute(new Float32Array(6).fill(0.5), 3)); return g; };
  const skin = () => new MeshStandardMaterial({ map: flat(), normalMap: flat() });
  put(new Mesh(car(), vehicleMaterial(skin(), { glass: true })), 1.5);
  put(new Mesh(car(), vehicleMaterial(skin(), { glass: true, split: 1 })), 1.6);
  // Warga jauh dari berkas aslinya, dan pesta di akhir cerita
  const file = readFileSync('public/models/jauh.bin'), crowd = new Distant();
  crowd.build(scene, file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
  crowd.begin(0.1); crowd.put('euis', 0, 0, 0, 0, 1, 1.2, 0.3, null, 0.5); crowd.put('dadang', 1, 0, 0, 1, 1, 0, 0, 'sit', 0.2); crowd.end();
  celebrate(scene, prop(), propMaterial({ plain: true }), { x: 0, z: 0 }, () => 0);
  const jalur = { at: 0, trip: { pts: [{ x: 0, z: 0 }, { x: 0, z: 60 }], cum: [0, 60], road: [null, null], turns: [], length: 60 }, point: (s: number) => ({ x: 0, z: s, road: null }), next: () => ({ at: 40, x: 0, z: 40, kind: 'kiri', yaw: 1, name: '', exit: 0 }) } as unknown as Navigator;
  new Guide(scene).update(new Vector3(), jalur, { x: 0, z: 60, color: '#ffffff' }, () => 0);
  put(new InstancedMesh(car(), vehicleMaterial(skin(), { instanced: true }), 2), 1.7);

  // Luar kota: tanah bersarang, aspal, padi, pohon jauh; dan benda kegiatan
  const line = Array.from({ length: 40 }, (_, i) => [0, -i * 25]).flat(), road = { id: 'way/1', pts: line, width: 9, kind: 'primary', foot: false, out: true };
  const luar = new Luar(scene, { terrain: new Terrain(grid(1000), grid(30720)), surface: surface as Texture, cover: flat(), city, map: { chunks: {}, roads: [road], places: [], playRadius: 500, luar: { route: line, green: [{ k: 'sawah', ring: [20, -900, 60, -900, 60, -700, 20, -700] }], fuel: [] } } } as unknown as World);
  for (let i = 0; i < 5; i++) luar.update(10, -800, 200);
  const leaf = cardOf(flat()), tree = new InstancedBufferGeometry();
  tree.setIndex(leaf.geometry.getIndex());
  for (const k of ['position', 'normal', 'uv']) tree.setAttribute(k, leaf.geometry.getAttribute(k));
  tree.setAttribute('spot', new InstancedBufferAttribute(new Float32Array([0, 0, 0, 1, 1, 0, 0, 1]), 4)); tree.instanceCount = 2;
  put(new Mesh(tree, leaf.material), 1.2);
  for (const n of ['piring', 'sendok', 'gelas', 'api'] as const) put(barang(n), 0.3);
  for (const n of ['uap', 'asap', 'air'] as const) put(uap(n), 0.4);

  const body = attr(new PlaneGeometry(1, 1), 'uv1', 2);
  body.setAttribute('skinIndex', new Uint16BufferAttribute(new Uint16Array(16), 4));
  body.setAttribute('skinWeight', new BufferAttribute(new Float32Array(16).map((_, i) => (i % 4 ? 0 : 1)), 4));
  body.morphAttributes.position = [new BufferAttribute(new Float32Array(12), 3)];
  body.morphTargetsRelative = true;
  const person = new SkinnedMesh(body, humanMaterial(new MeshStandardMaterial({ map: flat(), normalMap: flat() }))), bone = new Bone(), holder = new Group();
  holder.add(person);
  person.add(bone);
  person.bind(new Skeleton([bone]));
  put(person, 0.5);
  const beast = body.clone(); // kuda: tulang tanpa morph
  beast.morphAttributes = {};
  const horse = new SkinnedMesh(beast, coatMaterial(new MeshStandardMaterial({ map: flat() }))), spine = new Bone();
  horse.add(spine);
  horse.bind(new Skeleton([spine]));
  put(horse, 0.6);
  // Ruangan: perabot, kain, dan layar
  put(new Mesh(new PlaneGeometry(1, 1), furnitureMaterial(new MeshStandardMaterial({ map: flat(), normalMap: flat() }))), 0.7);
  const room = new RoomBuild({ cuboid: () => null, drop: () => undefined } as unknown as Physics, 4, 4, 3);
  room.shell('keramik', new Color(0xffffff)); room.cloth(0, 0, 1, 1, 0x336633, 0xddccaa); room.screen(0, 1, 0, 1, 0.6, 0); room.bulb(0, 0);
  await room.finish(scene, cityMaterial(city));
  room.group.position.set(-ROOM.x, 0, -ROOM.z);
  sky.room = { lamps: room.lamps, big: false };
  scene.add(holder);

  const air = new Air(scene, { decor: { pohon: [1, 1, 0] }, places: [] } as unknown as MapData, () => 0);
  air.setLevel(2);
  air.update(new Vector3(), new Vector3(), [{ x: 1, y: 1, z: 1, kind: 'asap', vx: 0, vz: 0, amount: 1 }], [], sky);
  sky.rain = 1; // tetes dan percikan ikut divalidasi
  sky.raining = true;
  let draws = 0;
  for (let i = 0; i < 3; i++) {
    sky.update(0.1, 1, new Vector3(), 0, [{ x: 0, y: 3, z: 0 }], renderer, { top: () => -1000, ground: () => 0 });
    look.setLevel(i as 0 | 1 | 2);
    look.mood(sky.mood);
    look.render();
    draws = Math.max(draws, renderer.info.render.drawCalls);
    await new Promise((r) => setTimeout(r, 60));
  }
  expect(draws).toBeGreaterThan(8);
  expect((renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend).toBe(true);
  expect([...new Set(errors)].map((e) => e.slice(0, 900))).toEqual([]);
  errors = [];
}, 30000);
