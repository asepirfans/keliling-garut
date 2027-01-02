import { Color, Mesh, NoToneMapping, PCFShadowMap, PerspectiveCamera, RenderTarget, Scene, Vector3, WebGPURenderer } from 'three/webgpu';
import './style.css';
import './sentuh.css';
import './depan.css';
import { Actor, focus, gerakLain, loadModel } from './actor/actor.ts';
import { jalanBuntu } from './city/buntu.ts';
import { by, Crowd, FIRST, LALU, RIDERS } from './city/crowd.ts';
import { propMaterial } from './core/materials.ts';
import { Decor } from './city/decor.ts';
import { loadDecorModels } from './city/models.ts';
import * as perhatian from './actor/perhatian.ts';
import { Navigator, type Rute } from './city/arah.ts';
import { NavHub } from './city/nav.ts';
import { roadIndex, away } from './city/index.ts';
import { MainBola } from './city/bola.ts';
import { Luar } from './world/luar.ts';
import { Jalanan } from './world/jalanan.ts';
import { Singgah } from './world/singgah.ts';
import { RoadGraph } from './city/roads.ts';
import { ROUTES, Traffic, type Obstacle } from './city/traffic.ts';
import { DelmanCrew } from './city/delman.ts';
import { loadHorse } from './city/horse.ts';
import { loadProp, loadVehicle, pelepas } from './core/assets.ts';
import type { Song } from './core/music.ts';
import { Sound } from './core/audio.ts';
import { env } from './core/env.ts';
import { Input } from './core/input.ts';
import { Physics, siapFisika } from './core/physics.ts';
import { FrameLimiter } from './frame-limiter.ts';
import { Game, makePosts, type Spots } from './game/game.ts';
import { DISHES, cartForm, dishAt, tentForm } from './game/food.ts';
import { Indoor } from './game/indoor.ts';
import { Life } from './game/life.ts';
import { NAMES } from './game/rooms.ts';
import { Angkot } from './game/angkot.ts';
import { Domba, sheep } from './game/domba.ts';
import { Spion } from './vehicle/spion.ts';
import { DelmanRide } from './game/ride.ts';
import { Fight } from './game/fight.ts';
import { Aksi, MODES, type Mode } from './game/aksi.ts';
import { Borrow } from './game/borrow.ts';
import { Seats } from './game/seats.ts';
import { Cerita, MISSIONS } from './game/cerita.ts';
import { celebrate } from './world/party.ts';
import { cityMaterial } from './world/buildings.ts';
import { Imah } from './world/imah.ts';
import { Kampung } from './game/kampung.ts';
import { fresh, load, rupiah, store } from './game/state.ts';
import { pushOut } from './player/collide.ts';
import { Player, isRoom } from './player/player.ts';
import { BigMap, type Poi } from './ui/bigmap.ts';
import { Hp } from './ui/hp.ts';
import { Hud, byId } from './ui/hud.ts';
import { LAPAK } from './city/models.ts';
import { findSentra } from './world/sentra.ts';
import { Kriya } from './game/kriya.ts';
import { PENUH } from './game/daerah.ts';
import { Jawara } from './game/jawara.ts';
import { Penjaga, TANGGA } from './core/ringan.ts';
import { Sinema } from './game/sinema.ts';
import { Apotek } from './game/obat.ts';
import { Bengkel } from './game/bengkel.ts';
import { Jadwal } from './game/jadwal.ts';
import { Usil } from './game/usil.ts';
import { Silat } from './game/silat.ts';
import { Buku } from './game/buku.ts';
import { Kejadian } from './game/kejadian.ts';
import { Perjalanan } from './game/perjalanan.ts';
import { Tebas } from './game/tebas.ts';
import { Tabrak } from './game/tabrak.ts';
import { Kantuk } from './game/kantuk.ts';
import { Satwa } from './world/satwa.ts';
import { Title } from './ui/title.ts';
import { kenali } from './core/ktx.ts';
import { bekasJatuh, denyut } from './core/denyut.ts';
import { Depan } from './ui/depan.ts';
import { bungkus, pasangMiring, penuh, tegak } from './ui/miring.ts';
import { berat, hapusSimpanan, hemat, pakai, panaskan, simpanan, unduhSemua } from './core/berkas.ts';
import { PRESETS, batas, rasio, loadSettings, saveSettings, type Quality } from './ui/settings.ts';
import { Rider } from './vehicle/rider.ts';
import { Atmosphere } from './world/atmosphere.ts';
import { DOORS, estimateView } from './world/buildings.ts';
import { ChunkManager } from './world/chunks.ts';
import { loadMap, loadWorld } from './world/data.ts';
import { langsung, Look, type Style } from './world/look.ts';
import { createGround } from './world/ground.ts';
import { Shelter } from './world/shelter.ts';
import { Solids } from './world/solids.ts';
import { loadSky } from './world/skylut.ts';
import { loadPhotoSky } from './world/langitfoto.ts';
import { loadGrit } from './world/butir.ts';
import { Air, type Source, type Wheel } from './world/air.ts';
import { enliven, label } from './world/suasana.ts';
import { createBanners } from './world/banners.ts';
import { Guide } from './world/guide.ts';
import { pertajamKota } from './world/citytex.ts';
import { Landmarks, ornaments, tidy, type Bulb } from './world/landmarks.ts';
import { makeSpots, roadside } from './world/spots.ts';
import { MALL, mallAt } from './world/mall.ts';

const loading = byId('loading');
const FALLBACK = 'garut-3d-webgl';
function sessionFlag(): boolean {
  try { return sessionStorage.getItem(FALLBACK) === '1'; } catch { return false; }
}
/** Ada perangkat yang mengaku mendukung WebGPU lalu gagal. Muat ulang dengan WebGL 2 untuk sesi ini. */
let depan: Depan | null = null;
function fallBack(): void {
  depan?.ingat();
  try {
    sessionStorage.setItem(FALLBACK, '1');
    location.reload();
  } catch {
    fail('Grafiknya belum bisa dijalankan di perangkat ini.\nTambahkan ?webgl di akhir alamat, lalu muat ulang halamannya.');
  }
}
const GAGAL = (e: unknown): string => `Gamenya gagal dimuat. Cek sambungan internetmu, lalu ketuk layar untuk mencoba lagi.\n${e instanceof Error ? e.message : String(e)}`;
function fail(text: string): void {
  if (!loading.isConnected) document.body.append(loading);
  loading.classList.remove('pergi', 'pilih', 'jalan'); document.body.classList.remove('memuat', 'berangkat'); loading.onclick = () => location.reload(); byId('judul').hidden = byId('loading-mulai').hidden = true;
  loading.hidden = false;
  byId('loading-teks').textContent = text; byId('loading-teks').hidden = false;
  byId('loading-isi').parentElement!.hidden = true;
}
let done = 0;
/** Langkah membangun kota yang sudah lewat, termasuk gambar-gambar pertamanya. */
let tahap = 0;
const TOTAL = 5;
/** Semua yang dipakai sebelum tombol mulai tampil, menurut urutan dibutuhkannya. Diunduh terus tanpa menunggu tahap sebelumnya selesai. */
const AWAL = ['map/map.json', 'map/jalur.bin', 'map/terrain.json', 'map/near.bin', 'map/mid.bin', 'map/far.bin', 'map/surface.webp', 'map/cover.webp', 'textures/kota-warna-kecil.bin', 'textures/kota-detail-kecil.bin',
  'models/warga/asep.glb', ...['gerak', 'gerak2', 'gerak4'].flatMap((g) => [`models/${g}_m.glb`, `models/${g}_f.glb`]), ...FIRST.map((m) => `models/warga/${m}.glb`)];
/** Dipakai segera setelah itu: diunduh selagi prosesornya menyelesaikan kota. */
const LANJUT = ['models/gerak3_m.glb', 'models/gerak3_f.glb', ...['motor_bebek', 'motor_sport', 'motor_patroli'].map((n) => `models/benda/${n}.glb`), ...LALU.map((n) => `models/warga/${n}.glb`)];
/** Layar muat tanpa kata-kata: hanya gambar, logo, dan garis kemajuan. Pembaca layar tetap mendapat angkanya. */
const stage = (): void => { const isi = Math.min((pakai.unduh + pakai.simpan) / (berat(AWAL) || Infinity), 1), n = Math.min(Math.round(isi * 66 + (Math.min(done, TOTAL) / TOTAL) * 12 + Math.min(tahap / 12, 1) * 21), 99), bar = document.getElementById('loading-isi'); if (!bar) return; byId('loading-persen').textContent = `${Math.max(n, 1)}%`; bar.style.width = `${Math.max(n, 4)}%`; bar.parentElement!.setAttribute('aria-valuenow', String(n)); };
stage();
/** Lepaskan utas sebentar di antara tahap memuat: layar bergerak dan sampah memori tahap sebelumnya sempat dibuang. */
const napas = (): Promise<void> => new Promise((ok) => { tahap++; stage(); setTimeout(ok, 12); });
function progress<T>(job: Promise<T>): Promise<T> { return job.then((v) => { done++; stage(); return v; }); }

async function start(): Promise<void> {
  try { sessionStorage.removeItem('garut-3d-ulang'); } catch { /* penyimpanan diblokir */ }
  void siapFisika().catch(() => undefined); panaskan([...AWAL, ...LANJUT]);
  const garis = window.setInterval(stage, 250);
  const params = new URLSearchParams(location.search);
  const sentuh = matchMedia('(pointer: coarse)').matches, awalan = loadSettings();
  const auto = params.has('debug') && !params.has('judul'), save = load(), old = save.mulai || save.misi.dodol > 0;
  const sound = new Sound();
  sound.volume = awalan.volume; sound.music.volume = awalan.musicVolume; sound.music.on = awalan.music;
  let singkap = 0; // sekian gambar lagi layar muatnya disingkap
  let themeAt = Infinity; // lagu tema menunggu bunyi logo selesai
  let saatMiring: (tegak: boolean) => void = () => undefined;
  const mendatar = !params.has('tegak'); if (!mendatar) byId('miring').remove(); else pasangMiring((on) => saatMiring(on));
  depan = auto ? null : new Depan(() => { sound.start(); if (sentuh) void penuh(); sound.music.sting('logo'); themeAt = performance.now() + 6200; });
  if (old && !auto) { byId('j-lanjut').hidden = byId('u-maju').hidden = false; byId('utama').classList.add('lanjut', 'belum'); byId('u-judul').textContent = MISSIONS[save.cerita.m]?.title ?? 'Garut punyamu'; byId('j-baru').textContent = 'Mulai dari awal'; }
  // HP digambar langsung ke layar, kecuali pemain sendiri memilih Sedang atau Tinggi.
  const direct = (sentuh && (awalan.auto || !['medium', 'high'].includes(awalan.quality))) || params.has('langsung');
  // Di HP dipakai WebGL 2: WebGPU di banyak HP masih sering ditutup paksa oleh pengandarnya.
  const webgl = params.has('webgl') || sessionFlag() || (sentuh && !params.has('webgpu'));
  const canvas = byId<HTMLCanvasElement>('view');
  const renderer = new WebGPURenderer({ canvas, antialias: direct, alpha: !direct, reversedDepthBuffer: true, forceWebGL: webgl });
  if (direct) langsung(renderer);
  if (!webgl) {
    const reportLoss = renderer.onDeviceLost;
    renderer.onDeviceLost = (info: Parameters<typeof reportLoss>[0]) => { reportLoss.call(renderer, info); fallBack(); };
    // Kalau proses GPU mati saat inisialisasi, sebagian browser hanya menolak promise tanpa melaporkan device.lost.
    addEventListener('unhandledrejection', (e) => { if (/instance dropped|device.*lost/i.test(String(e.reason?.message ?? e.reason))) fallBack(); });
  }
  // Semua unduhan dimulai sekarang; kotanya dibangun tahap demi tahap begitu bahan tahap itu sampai, tidak menunggu semuanya lengkap.
  const nanti = <T>(p: Promise<T>): Promise<T> => { p.catch(() => undefined); return p; };
  const kartu = nanti(renderer.init().then(() => { kenali(renderer); pelepas(renderer); })), petanya = nanti(loadMap());
  const dunia = nanti(progress(Promise.all([loadWorld(petanya), loadSky(), loadPhotoSky(), loadGrit()]).then(([w]) => w))), hiasan = nanti(progress(loadDecorModels()));
  const kendaraan = nanti(Promise.all([loadVehicle('motor_matic'), loadVehicle('mobil_keluarga'), loadVehicle('mobil_lcgc'), loadVehicle('angkot'), loadVehicle('pikap_bak'), loadProp('delman'), loadHorse()]));
  const map = await petanya;
  tidy(map); await napas();
  enliven(map); await napas();
  const index = roadIndex(map);
  await kartu;
  const world = await dunia, { terrain } = world;
  renderer.toneMapping = NoToneMapping; // tone mapping dan warna akhir diurus Look
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const settings = loadSettings();
  // Kalau kemarin halamannya ditutup paksa di tengah permainan (biasanya memori HP habis), mulai lagi dengan beban lebih ringan.
  const jatuh = bekasJatuh();
  if (jatuh && settings.auto) { settings.atas = Math.min(Math.max(settings.atas + 1, 4), TANGGA.length - 1); settings.tangga2 = Math.max(settings.tangga2, settings.atas); saveSettings(settings); }
  const penjaga = new Penjaga(settings.tangga2, settings.atas);
  renderer.onDeviceLost = ((lama) => (info: Parameters<typeof lama>[0]) => { if (!webgl) { lama.call(renderer, info); return; } try { game.persist(); } catch { /* belum mulai */ } settings.atas = settings.tangga2 = Math.min(Math.max(penjaga.at + 1, 4), TANGGA.length - 1); saveSettings(settings); location.reload(); })(renderer.onDeviceLost);
  const preset = () => PRESETS[settings.auto ? TANGGA[penjaga.at].q : settings.quality];
  const scene = new Scene();
  const camera = new PerspectiveCamera(58, 1, 0.12, 45000);
  const atmosphere = new Atmosphere(scene);
  const look = new Look(renderer, scene, camera); look.langsung = direct; look.susun();
  atmosphere.hour = save.jam;
  atmosphere.setLamps(preset().lamps);
  scene.add(createGround(world));
  await napas();
  const chunks = new ChunkManager(world, scene);
  const near = (x: number, z: number) => chunks.close(x, z);
  const height = (x: number, z: number) => terrain.height(x, z);
  const decorated = ornaments(map, (x, z) => roadside(map, near, x, z));
  label(map);
  const physics = await progress(Physics.create(terrain, map));
  const models = await hiasan, decor = new Decor(map, terrain, physics, scene, models, true);
  await napas();
  const shelter = new Shelter(map, terrain), solids = new Solids(map, terrain);
  shelter.onCover = (c) => physics.veil(c.x, c.y + 0.1, c.z, c.cos, c.sin, c.hx, c.hz);
  for (const c of shelter.covers) shelter.onCover(c);
  shelter.stream(0, 0, 420, 999);
  await napas();
  const landmarks = new Landmarks(scene, terrain, physics, solids, world.city);
  landmarks.create(decorated);
  const cover = { top: (x: number, z: number) => shelter.top(x, z), ground: height };
  await napas();
  const luar = new Luar(scene, world);
  await napas();
  const graph = new RoadGraph(map.roads, (x, z) => Math.hypot(x, z) < map.playRadius - 8 || luar.inside(x, z) || luar.gap(x, z) < 230);
  const input = new Input(canvas);
  input.onFirst = () => sound.start();
  sound.music.prefetch('logo');
  let gas = 0, riding = false, mood: Song = 'jelajah';

  /** Tidak mepet tiang, tembok landmark, atau perabot. */
  const roomy = (x: number, z: number) => { const [a, b] = solids.push(x, z, 0.9); return Math.hypot(a - x, b - z) < 0.05; };
  const spots: Spots = makeSpots(map, near, roomy);
  const side = (x: number, z: number) => roadside(map, near, x, z, roomy);
  const receivers = ([[2, 'masjid'], [0, 'stasiun'], [4, 'pendopo']] as const).flatMap(([person, id]) => { const p = map.places.find((q) => q.id === id); return p ? [{ person, ...side(p.x, p.z) }] : []; });
  /** Titik kosong di luar kota: tidak kena rumah, perabot, atau aspal. */
  const vacant = (x: number, z: number, m: number) => { const [a, b] = solids.push(x, z, m), [c, d] = pushOut(x, z, m, near(x, z)); return Math.hypot(a - x, b - z) + Math.hypot(c - x, d - z) < 0.01 && !luar.nearRoad(x, z, m); };
  await napas();
  const singgah = new Singgah(scene, map, world.city, physics, solids, luar, height, vacant);
  const jalanan = new Jalanan(scene, map, terrain, world.city, physics, solids, luar, graph, vacant);
  await napas();
  const nav = new NavHub(map, solids, index, (x, z) => chunks.near(x, z));
  const axis = (x: number, z: number) => { let best = 90, out: { x: number; z: number; yaw: number; w: number } | null = null; for (const { road: q, i } of index.near(x, z, 90)) { if (q.foot || q.bridge || q.width < 5) continue; const d = away(q, i, x, z); if (d < best) { best = d; const ax = q.pts[i - 2], az = q.pts[i - 1], dx = q.pts[i] - ax, dz = q.pts[i + 1] - az, t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0), 1); out = { x: ax + dx * t, z: az + dz * t, yaw: Math.atan2(dx, dz), w: q.width }; } } return out; };
  singgah.town(map, axis, vacant); singgah.facades(map);
  const sentra = findSentra(map, { height, clear: vacant, road: (x, z) => nav.isRoad(x, z) || luar.nearRoad(x, z, 0.4), side, dodol: spots.dodol });
  singgah.crafts(sentra);
  await napas();
  const posts = makePosts(map, spots, receivers, (x, z) => (luar.inside(x, z) && Math.max(Math.abs(x), Math.abs(z)) > 520 ? !vacant(x, z, 0.5) : nav.blocked(x, z) || nav.isRoad(x, z)), singgah.stalls, sentra);
  const crowd = new Crowd(nav, terrain, scene, near, posts, solids, shelter);
  crowd.buntu = jalanBuntu(graph.nodes);
  const [model] = await Promise.all([progress(loadModel('asep', 'm', 0.935)), progress(crowd.load())]);
  for (let i = 0; i < 14; i++) crowd.warm(); // langkah dan pose diam lebih dulu; sisanya dicicil saat bermain
  const actor = new Actor(model);
  scene.add(actor.root);
  const onRoad = (x: number, z: number) => index.at(x, z).some(({ road, i }) => !road.foot && away(road, i, x, z) < road.width / 2);
  const player = new Player(actor, camera, input, physics, terrain, sound, near, onRoad, (x, z) => (isRoom(x) ? 0 : solids.floor(x, z)), (x, y, z) => shelter.exposed(x, y, z));
  player.beyond = (x, z) => luar.inside(x, z);
  player.separate = (x, z, r) => (isRoom(x) ? { x: 0, z: 0 } : crowd.separate(x, z, r));
  await napas();
  const [matic, mpv, hatch, angkot, pikap, cart0, pony] = await kendaraan;
  const traffic = new Traffic(graph, { motor: matic, mpv, hatch, angkot, pikap, delman: { parts: cart0, source: matic.source } }, physics, { height: (x, z) => solids.ramp(x, z) }, scene, (kind) => (kind === 'delman' ? new DelmanCrew(pony, crowd.actor(10), scene, (at) => sound.clop(at.x, at.y, at.z)) : new Rider(crowd.actor(traffic.star ?? RIDERS[Math.floor(Math.random() * RIDERS.length)]), scene)));
  traffic.bikes = { matic, keluarga: mpv, lcgc: hatch, bak: pikap };
  // Bentuk mobil lain menyusul setelah permainan jalan, supaya unduhan awal kecil.
  const susul = async (): Promise<void> => {
    const coba = (p: Promise<unknown>): Promise<unknown> => p.catch((e: unknown) => console.warn('Susulan tidak termuat', e));
    await Promise.all([coba(gerakLain()), ...([['bebek', 'motor_bebek'], ['sport', 'motor_sport'], ['patroli', 'motor_patroli']] as const).map(async ([k, f]) => { traffic.bikes[k] = await loadVehicle(f).catch(() => undefined); })]); await crowd.susul();
    await coba(landmarks.hias()); await coba(pertajamKota(world.city)); traffic.bikes.skuter = await loadVehicle('motor').catch(() => undefined); };
  const more = async (): Promise<void> => { if (hemat) return; for (const [k, f] of [['suv', 'mobil_suv'], ['besar', 'mobil_besar'], ['kotak', 'mobil_kotak'], ['terpal', 'pikap_terpal'], ['boks', 'mobil_boks']] as const) traffic.bikes[k] = await loadVehicle(f).catch(() => undefined); };
  const own = traffic.create('motor', new Color(0x9a1d18), null, 'matic'), bus = traffic.create('angkot', undefined, ROUTES[2]), line10 = traffic.create('angkot', undefined, ROUTES.find((q) => q.no === '10')), rental = traffic.create('hatch', new Color(0xb9bcc0), null, 'lcgc');
  const fleet = [own, bus, rental, line10];
  for (const v of fleet) solids.movers.add(v.box);
  traffic.redLight = (x, z, yaw) => jalanan.stop(x, z, yaw);
  traffic.seen = (x, z) => crowd.inView(x, z);
  traffic.onSpawn = (v) => solids.movers.add(v.box);
  traffic.onRemove = (v) => solids.movers.delete(v.box);
  player.push = (x, z, r, skip) => { [x, z] = solids.push(x, z, r, skip); return pushOut(x, z, r, near(x, z)); };

  const park = (v: typeof own, x: number, z: number) => { const s = side(x, z); v.place(s.x, s.z, s.yaw + Math.PI / 2); };
  chunks.update(save.x, save.z, 200);
  for (let i = 0; i < 40; i++) luar.update(save.x, save.z);
  park(own, save.x + 3, save.z);
  const station = map.places.find((p) => p.id === 'stasiun');
  /** Mobil diparkir sejajar di tepi kiri jalan, di tengah ruas, supaya tidak menutup simpang. */
  const kerbside = (v: typeof own, x: number, z: number) => {
    let best = Infinity;
    for (const i of graph.within(x, z, 160)) for (const e of graph.nodes[i].edges) {
      const a = graph.nodes[i], b = graph.nodes[e.to], w = e.road.width;
      if (e.road.foot || e.road.bridge || w < 6 || e.length < 34 || (e.road.oneway && !e.forward)) continue;
      const yaw = Math.atan2(b.x - a.x, b.z - a.z), out = w / 2 - v.spec.half[0] - 0.2, px = (a.x + b.x) / 2 + Math.cos(yaw) * out, pz = (a.z + b.z) / 2 - Math.sin(yaw) * out, d = Math.hypot(px - x, pz - z);
      if (d >= best || fleet.some((q) => q !== v && Math.hypot(q.x - px, q.z - pz) < 8) || [1, -1].some((s) => { const [qx, qz] = solids.push(px + Math.sin(yaw) * s * 1.6, pz + Math.cos(yaw) * s * 1.6, 0.6); return Math.hypot(qx - px - Math.sin(yaw) * s * 1.6, qz - pz - Math.cos(yaw) * s * 1.6) > 0.05; })) continue;
      best = d; v.place(px, pz, yaw);
    }
    if (best === Infinity) park(v, x, z);
  };
  kerbside(bus, (station?.x ?? 0) - 45, (station?.z ?? 0) + 40);
  kerbside(rental, spots.kos.x + 8, spots.kos.z);

  const hud = new Hud(world.meta, map, height);
  hud.houses = near;
  const spion = new Spion();
  /** Kamera belakang atau dari mata pengendara. */
  const lens = (): void => { if (!player.vehicle && !player.passenger) return; player.cabin = !player.cabin; if (player.cabin) player.rig.pitch = 0.13; byId('b-kamera').setAttribute('aria-pressed', String(player.cabin)); hud.toast(player.cabin ? 'Kamera kemudi. Spionnya kaca beneran, coba lirik.' : 'Kamera belakang.', 2.5); };
  const game = new Game({ player, crowd, traffic, graph, hud, sound, atmosphere, map, terrain, scene, input, spots, fleet, motor: own, angkot: bus, roadside: side, renderer }, save);
  // --- Jajanan, bengkel, dan usaha sendiri
  const carts = [...triples(map.decor.gerobak), ...triples(map.decor.tenda)].map((q, i) => ({ x: q.x, z: q.z, dish: dishAt(i) }));
  // Cari tepi jalan kosong yang berjarak dari kos, supaya tombol aksinya tidak berebut.
  const apart = (from: number, taken: { x: number; z: number }[]) => {
    for (let r = from; r < 160; r += 6) for (let a = 0; a < 6.28; a += 0.5) { const s = side(spots.kos.x + Math.sin(a) * r, spots.kos.z + Math.cos(a) * r); if (taken.every((q) => Math.hypot(q.x - s.x, q.z - s.z) > 11) && !carts.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < 7) && Math.hypot(...((q) => [q[0] - s.x, q[1] - s.z] as const)(solids.push(s.x, s.z, 1))) < 0.1) return s; }
    return side(spots.kos.x + from, spots.kos.z);
  };
  const stall = apart(12, [spots.kos, spots.dodol, sentra.modif, ...sentra.apotek]), workshop = { ...sentra.bengkel };
  const cart = models.find((q) => q.kind === 'gerobak')!, tent = models.find((q) => q.kind === 'tenda')!, plain = propMaterial({ plain: true });
  let shop: Mesh | null = null;
  const openStall = (level: number) => {
    if (shop) scene.remove(shop);
    shop = new Mesh((level > 1 ? tent : cart).near, plain);
    shop.position.set(stall.x, height(stall.x, stall.z), stall.z); shop.rotation.y = stall.yaw; shop.castShadow = shop.receiveShadow = true;
    scene.add(shop);
    if (posts.some((q) => q.role === 'karyawan')) return;
    physics.box(stall.x, stall.z, stall.yaw, [0.8, 0.9, 0.45]); solids.add(stall.x, stall.z, stall.yaw, 0.8, 0.45);
    posts.push({ x: stall.x - Math.sin(stall.yaw) * 0.85, z: stall.z - Math.cos(stall.yaw) * 0.85, yaw: stall.yaw, pose: null, role: 'karyawan', model: 7, id: 9001 });
  };
  posts.push({ x: workshop.x, z: workshop.z, yaw: workshop.yaw, pose: null, task: 'montir', role: 'montir', model: 1, id: 9000 });
  { const q = sentra.modif, c = Math.cos(q.yaw), n = Math.sin(q.yaw); posts.push({ x: q.x - c * 2.45 - n * 4.1, z: q.z + n * 2.45 - c * 4.1, yaw: q.yaw + 0.5, pose: null, task: 'montir', role: 'montir', model: by('dadang'), id: 9002 }); }
  sentra.apotek.forEach((q, i) => posts.push({ x: q.x - Math.sin(q.yaw) * 1.45, z: q.z - Math.cos(q.yaw) * 1.45, yaw: q.yaw, pose: null, role: 'apoteker', model: by('rina'), id: 9010 + i }));
  // Trayek 10 melewati Tarogong, Leles, dan Kadungora seperti aslinya; titik berhentinya perkiraan.
  const stopAt = (id: string, name?: string) => { const q = map.places.find((o) => o.id === id); if (!q) return []; const rt = q.z < -700 ? map.luar?.route ?? [] : []; let k = -1; for (let i = 0; i < rt.length; i += 2) if (k < 0 || Math.abs(rt[i + 1] - q.z) < Math.abs(rt[k + 1] - q.z)) k = i; const e = k < 0 ? side(q.x, q.z) : side(rt[k], rt[k + 1]); return [{ x: e.x, z: e.z, name: name ?? q.name }]; };
  const terminal = map.places.find((q) => q.id === 'terminal');
  const jurusan = [terminal ? { ...side(terminal.x, terminal.z), name: 'Terminal Guntur' } : { ...spots.stops[0] }, ...stopAt('ciplaz', 'Ciplaz'), ...stopAt('simpanglima'), ...stopAt('tarogong'), ...stopAt('tanjung'), ...stopAt('leuweungtiis'), ...stopAt('pasarleles'), ...stopAt('leles'), ...stopAt('kadungora')];
  game.angkot = new Angkot(game.d2, game, [{ no: '10', name: 'Terminal Guntur, Leles, Kadungora (18 km)', stops: jurusan, bus: line10 }, { no: '10', name: 'Terminal Guntur sampai Tarogong saja', stops: jurusan.slice(0, 4), bus: line10 }, { no: '03', name: 'Keliling kota', stops: spots.stops, bus }]);
  kerbside(line10, jurusan[0].x, jurusan[0].z);
  const hidden = map.places.flatMap((q, k) => { for (let i = 0; i < 90; i++) { const a = k * 2.1 + i * 2.4, d = 16 + (i % 9) * 3.4, x = q.x + Math.sin(a) * d, z = q.z + Math.cos(a) * d; if (vacant(x, z, 0.7) && (Math.max(Math.abs(x), Math.abs(z)) > 500 || (!nav.blocked(x, z) && !nav.isRoad(x, z)))) return [{ id: q.id, near: q.name, x, z }]; } return []; }).slice(0, 12);
  game.domba = new Domba(game.d2, game, scene, sheep(), hidden);
  game.rute = settings.rute;
  game.arah = new Navigator(map, graph, index, (ax, az, bx, bz) => nav.lead(ax, az, bx, bz));
  const life = game.life = new Life({ player, crowd, traffic, graph, hud, sound, atmosphere, map, terrain, scene, input, spots, fleet, motor: own, angkot: bus, roadside: side, renderer, nav, landmarks, carts, workshop, stall, openStall, camera, party: (at) => celebrate(scene, tent.near, plain, at, height) }, game);
  game.apotek = new Apotek(life.d, game, sentra.apotek);
  // --- Rumah Asep, pintu landmark, dan delman
  chunks.update(spots.kos.x, spots.kos.z, 200);
  const [homeId, homeDoors] = [...DOORS].filter(([, d]) => d[0].kind === 'warga' && Math.hypot(d[0].x - spots.kos.x, d[0].z - spots.kos.z) < 90).map(([id, d]) => [id, [...d].sort((a, b) => Math.hypot(a.x - spots.kos.x, a.z - spots.kos.z) - Math.hypot(b.x - spots.kos.x, b.z - spots.kos.z))] as const).filter(([, d]) => { const x = d[0].x + d[0].nx, z = d[0].z + d[0].nz, [a, b] = solids.push(x, z, 0.35); return Math.hypot(a - x, b - z) < 0.1 && !nav.isRoad(x, z); }).sort(([, a], [, b]) => Math.hypot(a[0].x - spots.kos.x, a[0].z - spots.kos.z) - Math.hypot(b[0].x - spots.kos.x, b[0].z - spots.kos.z))[0] ?? ['', []];
  const front = homeDoors[0] ? { x: homeDoors[0].x + homeDoors[0].nx * 0.95, z: homeDoors[0].z + homeDoors[0].nz * 0.95, yaw: Math.atan2(homeDoors[0].nx, homeDoors[0].nz) } : { ...spots.kos, yaw: 0 };
  Object.assign(spots.kos, { x: front.x, z: front.z, yaw: front.yaw });
  const indoor = game.indoor = new Indoor({ player, crowd, traffic, graph, hud, sound, atmosphere, map, terrain, scene, input, spots, fleet, motor: own, angkot: bus, roadside: side, renderer }, game, physics, world.city, (d) => !!DOORS.get(homeId)?.includes(d));
  const imah = new Imah(scene, cityMaterial(world.city), { ...front }, height, physics, solids);
  indoor.gates.push({ id: 'rumah', ...front, seed: 0, text: 'Masuk rumah' });
  /** Pintu landmark: titik bebas terakhir saat mendekat lurus dari depan. */
  const porch = (id: 'masjid' | 'stasiun' | 'pendopo', yaw: number, text: string) => {
    const c = map.places.find((q) => q.id === id);
    if (!c) return;
    const at = (d: number) => ({ x: c.x + Math.sin(yaw) * d, z: c.z + Math.cos(yaw) * d }), open = (d: number) => { const q = at(d), [a, b] = solids.push(q.x, q.z, 0.4), [e, f] = pushOut(q.x, q.z, 0.4, near(q.x, q.z)); return Math.hypot(a - q.x, b - q.z) + Math.hypot(e - q.x, f - q.z) < 0.05; };
    let d = 34, last = 34;
    for (let miss = 0; d > 1.5 && miss < 5; d -= 0.4) if (open(d)) { last = d; miss = 0; } else miss++;
    indoor.gates.push({ id, ...at(last), yaw, seed: 0, text });
  };
  porch('masjid', Math.atan2(0.91, 0.416), 'Masuk Masjid Agung'); porch('stasiun', 0, 'Masuk stasiun'); porch('pendopo', Math.PI, 'Masuk Pendopo');
  { const q = mallAt(0, 6.6); indoor.gates.push({ id: 'ciplaz', ...q, yaw: MALL.yaw, seed: 0, text: 'Masuk Ciplaz' }); }
  for (const [id, text] of [['way/184511196', 'Masuk Toserba Yogya'], ['way/1411381083', 'Masuk Super Indo']] as const) {
    chunks.update(DOORS.get(id)?.[0].x ?? 0, DOORS.get(id)?.[0].z ?? 0, 60);
    for (const q of DOORS.get(id) ?? []) indoor.gates.push({ id: 'swalayan', x: q.x + q.nx * 0.95, z: q.z + q.nz * 0.95, yaw: Math.atan2(q.nx, q.nz), seed: 1, text });
  }
  const rides = map.places.map((q) => ({ name: q.name, x: q.x, z: q.z }));
  const ride = game.ride = new DelmanRide({ player, crowd, traffic, graph, hud, sound, atmosphere, map, terrain, scene, input, spots, fleet, motor: own, angkot: bus, roadside: side, renderer }, game, [...rides, { name: 'Rumah', ...spots.kos }, ...spots.stops.slice(0, 3)], { x: 100, z: -30 });
  ride.halte = jurusan; ride.kota = spots.stops;
  const deps = { player, crowd, traffic, graph, hud, sound, atmosphere, map, terrain, scene, input, spots, fleet, motor: own, angkot: bus, roadside: side, renderer };
  const fight = game.fight = new Fight(deps, game);
  game.aksi = new Aksi(deps, game, { solids, scene, height, sees: (a, b) => physics.sees(a, b) });
  game.borrow = new Borrow(deps, game, decor, solids);
  game.seats = new Seats(map, solids, height);
  for (const s of singgah.seats) game.seats.add(s);
  const cerita = game.cerita = new Cerita(life.d, game);
  game.kampung = new Kampung(life.d, game, imah);
  let openSettings = () => {};
  const goHome = (): void => { game.kejadian.drop(); game.persist(); location.reload(); };
  const hp: Hp = new Hp({ game, cerita, d: life.d, sound, openMap: () => bigmap.toggle(true), photo: () => photo(true), settings: () => openSettings(), home: () => goHome(), focus: () => { if (!input.touch) canvas.focus(); } });
  game.onSelfie = (note) => { look.render(); hp.addPhoto(canvas, note); };
  game.settle = () => { const p = player.position; singgah.update(p.x, p.z); jalanan.settle(p.x, p.z); chunks.update(p.x, p.z, 200); luar.update(p.x, p.z, 200); physics.stream(p.x, p.z); shelter.stream(p.x, p.z, 200, 99); decor.stream(p.x, p.z, 110, 999); nav.update(p.x, p.z, 0); };
  cerita.onMessage = (who, text) => hp.receive(who, text);
  const guide = new Guide(scene);
  const shops = (x: number, z: number): Poi[] => (['distro', 'toko'] as const).flatMap((kind) => [...DOORS].filter(([, d]) => d[0].kind === kind).map(([id, d]) => ({ id: `t-${id}`, x: d[0].x + d[0].nx, z: d[0].z + d[0].nz, name: kind === 'distro' ? 'Toko baju' : 'Toko kelontong', kind: 'jajanan' as const, known: true, note: kind === 'distro' ? 'Beli baju baru' : 'Beli bahan masak' })).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z)).slice(0, 2));
  const pois = (): Poi[] => {
    const p = game.at, food = DISHES.flatMap((d): Poi[] => { const c = life.nearestCart(d.id, p.x, p.z); return c ? [{ id: `j-${d.id}`, x: c.x, z: c.z, name: d.name, kind: 'jajanan', note: save.jajan.includes(d.id) ? 'Sudah dicicipi' : d.note, known: true }] : []; });
    return [
      ...map.places.map((q): Poi => ({ id: q.id, x: q.x, z: q.z, name: q.name, kind: 'landmark', known: save.tempat.includes(q.id) || q.id === 'alun', note: landmarks.shots.find((s) => s.id === q.id)?.note })),
      ...landmarks.shots.filter((s) => !map.places.some((q) => q.id === s.id)).map((s): Poi => ({ id: s.id, x: s.x, z: s.z, name: s.name, kind: 'landmark', known: true, note: s.note })),
      ...food,
      { id: 'kos', ...spots.kos, name: 'Rumah Asep', kind: 'rumah', known: true, note: 'Tidur, masak, mandi, ganti baju' }, { id: 'delman', ...pt(ride.base), name: 'Pangkalan delman', kind: 'kerja', known: true, note: 'Naik delman keliling kota' }, ...shops(p.x, p.z), { id: 'motor', x: own.x, z: own.z, name: 'Motormu', kind: 'rumah', known: true }, { id: 'angkot', x: bus.x, z: bus.z, name: 'Angkot 03', kind: 'kerja', known: true, note: 'Pilih "Narik angkot" di HP' }, { id: 'angkot10', x: line10.x, z: line10.z, name: 'Angkot 10 Kadungora', kind: 'kerja', known: true, note: 'Pilih "Narik angkot" di HP' },
      ...game.aksi.starts.map((q): Poi => { const r = game.aksi.record(q.c.id); return { id: `b-${q.c.id}`, x: q.x, z: q.z, name: `Balapan ${q.c.name}`, kind: 'kerja', known: true, note: r ? `Terbaik: peringkat ${r.place}` : `Hadiah juara ${rupiah(q.c.prize)}` }; }), ...game.aksi.ramps.map((q, i): Poi => ({ id: `r-${q.id}`, x: q.x, z: q.z, name: `Papan loncat ${i + 1}`, kind: 'landmark', known: true, note: 'Ngebut lewat tengahnya' })),
      { id: 'bengkel', x: workshop.x, z: workshop.z, name: 'Bengkel Mang Ujang', kind: 'kerja', known: true, note: 'Cat, velg, knalpot, dan mesin' },
      { id: 'modif', ...pt(sentra.modif), name: 'Bengkel Modif Kang Dadang', kind: 'kerja', known: true, note: 'Cat, velg, knalpot, lampu kolong, mesin' },
      ...sentra.apotek.map((q, i): Poi => ({ id: `apotek-${i}`, ...pt(q), name: 'Apotek Cageur', kind: 'jajanan', known: true, note: 'Obat demam, batuk, vitamin, salep domba' })),
      { id: 'ronda', ...pt(sentra.ronda), name: 'Pos ronda', kind: 'landmark', known: true, note: 'Markas hansip. Ada kentongan dan sandal' },
      { id: 'pamidangan', ...pt(sentra.pamidangan), name: 'Pamidangan domba', kind: 'landmark', known: true, note: 'Ketangkasan domba Garut' }, { id: 'jaket', ...pt(sentra.jaket), name: 'Jaket kulit Pa Pardi', kind: 'landmark', known: true, note: 'Sukaregang' }, { id: 'cukur', ...pt(sentra.cukur), name: 'Cukur Asgar Kang Jajang', kind: 'landmark', known: true, note: 'Tukang cukur asli Garut' },
      ...(save.usaha.lv ? [{ id: 'usaha', x: stall.x, z: stall.z, name: save.usaha.lv > 1 ? 'Warung Asep' : 'Gerobak Asep', kind: 'rumah' as const, known: true, note: 'Ambil setoran' }] : []),
      ...[...spots.stops, ...jurusan.slice(1)].map((q): Poi => ({ id: `h-${q.name}`, x: q.x, z: q.z, name: q.name, kind: 'halte', known: true, note: jurusan.includes(q) ? 'Angkot 10: Terminal Guntur - Leles - Kadungora' : 'Halte angkot kota' })),
    ];
  };
  const bigmap = new BigMap(hud, map, {
    pois, player: () => ({ ...pt(game.at), yaw: player.vehicle ? player.vehicle.yaw : actor.yaw }),
    mark: (x, z, label) => { hud.markers.set('tanda', { x, z, color: '#b98cff', label }); game.reroute(); hud.toast(`Tujuan: ${label}`, 2.5); sound.click(); },
    unmark: () => { hud.markers.delete('tanda'); game.reroute(); },
    street: (x, z) => hud.streetAt(x, z), reach: (x, z) => luar.inside(x, z),
  });
  traffic.onHonk = (v) => sound.horn(v.kind === 'motor', 0.05);

  const ball = new MainBola(scene);
  const satwa = game.satwa = new Satwa(scene, { height: (x, z) => solids.floor(x, z), vacant, road: (x, z) => nav.isRoad(x, z) || luar.nearRoad(x, z, 0.6), zone: (x, z) => luar.zone(x, z), houses: (x, z) => near(x, z).filter((b) => { const [a, c] = b.ring ? [b.ring[0], b.ring[1]] : [x, z]; return Math.hypot(a - x, c - z) < 38; }).length });
  game.kriya = new Kriya(life.d, game, sentra, satwa);
  game.kantuk = new Kantuk(life.d, game);
  game.bengkel = new Bengkel(life.d, game, [{ ...sentra.modif, dalam: -2.5, nama: 'Bengkel Modif Kang Dadang', montir: 'Kang Dadang' }, { ...workshop, dalam: 2.6, nama: 'Bengkel Mang Ujang', montir: 'Mang Ujang' }], new Map([[own, 'motor'], [bus, 'angkot'], [rental, 'mobil'], [line10, 'angkot10']]));
  game.berdarah = settings.darah;
  { const l = map.decor.lapak ?? []; life.tires = LAPAK.flatMap((f, i) => (f === 1 ? [{ x: l[i * 3], z: l[i * 3 + 1] }] : [])); }
  game.kejadian = new Kejadian(life.d, game, map.luar?.route ?? []);
  game.jalan = new Perjalanan(life.d, game, game.kejadian, map.luar?.route ?? []);
  const buku = game.buku = new Buku(game, cerita, map.luar?.route ?? []);
  // Tempat latihan penca: sudut alun-alun yang lapang.
  const yard = ((): { x: number; z: number; yaw: number } => { for (let r = 0; r < 45; r += 3) for (let a = 0; a < 6.28; a += 0.5) { const x = 74 + Math.sin(a) * r, z = 2 + Math.cos(a) * r; if (!nav.isRoad(x, z) && [[0, 0], [2.6, 0], [-2.6, 0], [0, 2.6], [0, 5.4], [2.4, 5], [-2.4, 5], [0, -2]].every(([u, v]) => vacant(x + u, z + v, 0.9))) return { x, z, yaw: 0 }; } return { x: 74, z: 2, yaw: 0 }; })();
  game.silat = new Silat(life.d, game, yard); game.jawara = new Jawara(life.d, game);
  game.sinema = new Sinema(life.d, game, look, camera); game.sinema.on = settings.sinema;
  game.jadwal = new Jadwal(life.d, game); game.usil = new Usil(life.d, game, sentra.ronda);
  buku.onGo = (d) => game.jalan.to(d); buku.onToggle = (on) => { input.clear(); sound.music.duck(on); if (!on) canvas.focus(); };
  game.tebas = new Tebas(deps, game);
  game.tabrak = new Tabrak(deps, game, (x, z) => solids.floor(x, z));
  ball.onKick = (kid) => { game.harian.mark('bola'); if (!sound.speech.speaking && Math.random() < 0.5) game.obrolan.pass(kid); if (Math.random() < 0.3) life.rep(1); };
  const air = new Air(scene, map, height);
  const rows = (d: number[], tent: boolean) => Array.from({ length: d.length / 3 }, (_, i) => ({ x: d[i * 3], z: d[i * 3 + 1], rot: d[i * 3 + 2], y: height(d[i * 3], d[i * 3 + 1]), tent }));
  void createBanners(scene, [...[...rows(map.decor.gerobak, false), ...rows(map.decor.tenda, true)].map((q, i) => ({ ...q, dish: carts[i].dish.id, form: q.tent ? tentForm(i - map.decor.gerobak.length / 3) : cartForm(i) })), ...LAPAK.map((form, i) => { const [x, z, rot] = map.decor.lapak!.slice(i * 3, i * 3 + 3); return { x, y: height(x, z), z, rot, form, tent: false, stall: true, dish: ['bensin', 'ban', 'cukur', 'warkop'][form] }; })]);
  const smoky = carts.filter((c) => ['sate', 'basoaci', 'cuanki', 'burayot'].includes(c.dish.id)).map((c): Source => ({ x: c.x, y: height(c.x, c.z) + 1.05, z: c.z, kind: c.dish.id === 'sate' ? 'asap' : 'uap', vx: 0, vz: 0, amount: 1 }));
  const wornModel = () => (save.baju === 'asep' ? 'asep' : `asep_${save.baju}`);
  const resize = () => {
    renderer.setPixelRatio(Math.min(devicePixelRatio, rasio(settings.auto ? TANGGA[penjaga.at].q : settings.quality, sentuh), batas(settings.auto ? TANGGA[penjaga.at].q : settings.quality, innerWidth, innerHeight)) * (settings.auto ? TANGGA[penjaga.at].skala : 1));
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    player.fov = innerWidth < innerHeight ? 64 : 54;
  };
  const applyQuality = () => {
    const p = preset();
    spion.every = direct ? 0 : p.look < 0 ? 9 : p.look === 0 ? 5 : p.look === 1 ? 2 : 1; atmosphere.selang = p.look > 1 ? 1 : p.look > 0 ? 2 : 3;
    chunks.radius = p.chunkRadius;
    crowd.walkers = p.walkers;
    crowd.actors = p.actors;
    crowd.detail = p.detail;
    traffic.count = p.cars;
    decor.scale = p.decor;
    atmosphere.setShadows(p.shadowSize, p.shadowRange, p.look > 1 ? 1 : 0);
    atmosphere.setLamps(p.lamps);
    look.setLevel(p.look);
    env.relief.value = p.look > 0 ? 1 : 0;
    air.setLevel(Math.max(p.look, 0) as 0 | 1 | 2);
    look.style = settings.style; look.strength = settings.strength; look.brightness = settings.brightness;
    look.blur = settings.blur; look.reflections = settings.pantul;
    resize();
  };
  applyQuality();
  addEventListener('resize', resize);
  addEventListener('visibilitychange', () => { if (document.hidden) game.persist(); });
  bindPhone();

  // Bohlam yang benar-benar menerangi hanya beberapa yang terdekat.
  const lift = (b: Bulb): Bulb => ({ ...b, y: height(b.x, b.z) + b.y });
  const bulbs = [...landmarks.bulbs, ...singgah.bulbs, ...each(map.decor.lampu_emas, 1.1, 3.5).map(lift), ...each(map.decor.lampu, 1.7, 6.7).map(lift), ...each(map.decor.tenda, 0.3, 1.95).map((b) => ({ ...lift(b), power: 0.3 }))];
  let lit: typeof bulbs = [];
  const limiter = new FrameLimiter();
  let last = performance.now(), tick = 0, frames = 0, worst = 0, since = last, pace = 1 / 60, warming = true;
  // Mesin uji menggambar dengan prosesor: penjaganya dimatikan di ?debug supaya potretnya tidak berubah-ubah.
  const mengatur = !params.has('debug') || params.has('auto');
  saatMiring = (on) => { input.clear(); if (byId('jeda').hidden) sound.halt(on); }; if (mendatar && tegak()) saatMiring(true);
  const title = new Title(), facing = new Vector3();

  const frame = (dt: number) => {
    input.poll(dt);
    if (input.take('foto') && !game.laku.on) photo(!player.free);
    if (title.shown) input.clear();
    if (input.take('hp')) phone();
    hp.update(dt);
    if (tick % 150 === 0) hp.refresh();
    if (input.take('peta')) { byId('hp').hidden = true; if (!hud.talking && !game.laku.on) bigmap.toggle(); }
    if (input.take('payung')) toggleUmbrella();
    if (input.take('kamera')) lens();
    if (title.shown) title.aim(ride.base);
    if (title.shown && title.update(dt, camera, height)) chunks.update(title.focus.x, title.focus.z, 40);
    const p = title.shown ? title.focus : player.position, v = player.vehicle, inside = !!indoor.room;
    player.frozen = player.frozen || bigmap.shown || !byId('setelan').hidden;
    physics.step(dt);
    if (!title.shown) { game.sinema.direct(); player.update(dt, env.wet.value); }
    // Musik mengikuti suasana. Lagu motor baru masuk setelah benar-benar jalan, dan baru pergi setelah turun agak lama.
    gas = v && Math.abs(v.speed) > 2 ? Math.min(gas + dt, 8) : Math.max(gas - dt * (v ? 0.25 : 1), 0); if (gas > 3) riding = true; else if (gas <= 0) riding = false;
    { const h = atmosphere.hour, kota: Song = env.night.value > 0.5 ? 'malam' : riding ? 'motor' : h > 15 && h < 18.6 ? 'sore' : 'jelajah';
      const now: Song = player.cine ? cerita.film.song ?? (title.shown ? 'tema' : mood) : game.job?.kind === 'kurir' || game.aksi.music || cerita.malam.chase > 0 ? 'kilat' : cerita.malam.on ? 'tegang' : inside ? indoor.music : player.passenger ? 'sore' : kota;
      if (!player.cine) mood = now;
      sound.music.play(title.shown ? (performance.now() < themeAt ? null : 'tema') : hp.song && !player.cine ? hp.song : now); }
    if (inside) { room(dt, input); return; }
    const obstacles: Obstacle[] = [...(title.shown || player.passenger ? [] : [{ x: p.x, z: p.z, radius: v ? v.spec.half[0] + 0.2 : 0.35 }]), ...crowd.people.filter((q) => nav.isRoad(q.x, q.z)).map((q) => ({ x: q.x, z: q.z, radius: 0.3 })), ...[...fleet, ...game.aksi.cars].filter((q) => q !== v).flatMap((q) => [-1, 0, 1].map((k) => ({ x: q.x + q.box.s * k * (q.spec.half[2] - q.spec.half[0]), z: q.z + q.box.c * k * (q.spec.half[2] - q.spec.half[0]), radius: q.spec.half[0] })))];
    traffic.update(dt, p, obstacles);
    const danger = v && Math.abs(v.speed) > 3 ? { x: v.x, z: v.z, vx: Math.sin(v.yaw) * v.speed, vz: Math.cos(v.yaw) * v.speed } : null;
    if (warming && tick % 12 === 0) warming = crowd.warm();
    crowd.raining = atmosphere.rain;
    crowd.mood = Math.min(Math.max((atmosphere.hour - 4.6) / 1.8, 0.22), Math.max((23.2 - atmosphere.hour) / 2.4, 0.22), 1) * (1 - atmosphere.rain * 0.4);
    if (tick % 40 === 0) focus(crowd.sharpest(p, v || title.shown ? null : player.actor.root.visible ? wornModel() : null));
    camera.getWorldDirection(facing);
    { const l = Math.hypot(facing.x, facing.z) || 1; Object.assign(crowd.eyeAt, { x: camera.position.x, z: camera.position.z, fx: facing.x / l, fz: facing.z / l }); }
    perhatian.tick(dt);
    if (tick % 5 === 0) {
      perhatian.lewat.length = 0; for (const q of traffic.drivers) if (q.speed > 1.5 && Math.hypot(q.v.x - p.x, q.v.z - p.z) < 26) perhatian.lewat.push({ who: q.v, x: q.v.x, y: q.v.y + 1.1, z: q.v.z, power: 0.8 + Math.min(q.speed * 0.12, 1.4), reach: 11 });
      player.sekitar = title.shown ? [] : crowd.people.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 5).slice(0, 6).map((q) => ({ who: q, x: q.x, y: q.actor.root.position.y + q.actor.hip * 1.68, z: q.z, power: q.actor.talking > 0 ? 2.2 : 1.3, reach: 5 }));
    }
    crowd.update(dt, p, player.velocity, danger);
    satwa.update(dt, p, crowd.eyeAt, [{ x: p.x, z: p.z, speed: player.velocity, r: v ? v.spec.half[0] + 0.6 : 0 }, ...traffic.drivers.filter((q) => Math.hypot(q.v.x - p.x, q.v.z - p.z) < 45).map((q) => ({ x: q.v.x, z: q.v.z, speed: q.speed, r: q.v.spec.half[0] + 0.5 }))], Math.max(env.night.value, atmosphere.rain));
    ball.update(dt, crowd, p, height, !v && !title.shown && player.velocity > 0.6, () => sound.thump());
    ride.update(dt);
    if (!title.shown) { game.update(dt, input); game.carry(dt); indoor.update(dt); if (indoor.room) return; }
    for (const q of fleet) if (q !== v) q.setLod(Math.hypot(q.x - p.x, q.z - p.z) < 9 ? 0 : Math.hypot(q.x - p.x, q.z - p.z) < 30 ? 1 : 2);
    chunks.update(p.x, p.z);
    luar.update(p.x, p.z); jalanan.update(p.x, p.z, dt);
    if (tick % 6 === 3) physics.stream(p.x, p.z, 170, 330, 1);
    if (tick % 6 === 1) decor.stream(p.x, p.z);
    if (tick % 6 === 5) shelter.stream(p.x, p.z);
    if (tick % 15 === 0) { nav.update(p.x, p.z, player.velocity); }
    decor.update(p, crowd.eyeAt.fx, crowd.eyeAt.fz);
    if (hemat && tick % 120 === 0 && !satwa.loaded && Math.hypot(p.x - sentra.kandang.x, p.z - sentra.kandang.z) < 1800) satwa.load();
    if (tick % 30 === 0) { landmarks.update(p); singgah.update(p.x, p.z); }
    if (tick % 20 === 0) lit = bulbs.map((b) => ({ b, d: Math.hypot(b.x - p.x, b.z - p.z) })).sort((a, b) => a.d - b.d).slice(0, 4).map((q) => q.b);
    const exhaust = [...traffic.drivers.filter((d) => d.v.kind !== 'delman').map((d) => d.v), ...game.aksi.cars, ...(v ? [v] : [])].map((q): Source => ({ x: q.x - Math.sin(q.yaw) * (q.spec.half[2] + 0.05) + Math.cos(q.yaw) * 0.25, y: q.y + 0.3, z: q.z - Math.cos(q.yaw) * (q.spec.half[2] + 0.05) - Math.sin(q.yaw) * 0.25, kind: 'knalpot', vx: Math.sin(q.yaw) * q.speed, vz: Math.cos(q.yaw) * q.speed, amount: Math.min(0.35 + Math.abs(q.speed) * 0.05, 0.8) }));
    air.update(p, camera.position, smoky, exhaust, atmosphere);
    const rolling: Wheel[] = [...traffic.drivers.map((d) => d.v), ...game.aksi.cars, ...(v ? [v] : [])].map((q) => ({ x: q.x, y: q.y, z: q.z, yaw: q.yaw, speed: q.speed, rear: q.spec.half[2] * 0.72, side: q.kind === 'motor' ? 0 : q.spec.half[0] * 0.8, road: false }));
    if (!v && !title.shown && player.velocity > 3 && !player.passenger) rolling.push({ x: p.x, y: height(p.x, p.z), z: p.z, yaw: actor.yaw, speed: player.velocity, rear: 0, side: 0.12, road: false });
    air.kick(dt, rolling, camera.position, (x, z) => nav.isRoad(x, z));
    atmosphere.headlight(v ? v.point(0, v.kind === 'motor' ? 0.97 : 0.75, v.spec.half[2] + 0.05) : null, v ? v.yaw : 0);
    atmosphere.update(dt, Game.CLOCK, p, height(p.x, p.z), lit, renderer, cover);
    sound.update(dt, {
      x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: title.shown ? camera.rotation.y : player.camYaw, rain: atmosphere.rain, night: env.night.value, people: crowd.people.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 16).length,
      engines: traffic.drivers.map((d) => ({ x: d.v.x, y: d.v.y, z: d.v.z, speed: d.speed, small: d.v.kind === 'motor', d: Math.hypot(d.v.x - p.x, d.v.z - p.z) })).sort((a, b) => a.d - b.d).slice(0, 4),
      own: v ? { speed: v.speed, throttle: v.throttle, small: v.kind === 'motor', suara: v.suara } : null,
    });
    sound.siren(title.shown ? null : game.aksi.sirens);
    look.mood(atmosphere.mood);
    look.drive(dt, title.shown || player.cine ? null : v);
    spion.update(renderer, scene, camera, title.shown || player.cine ? null : v ?? player.passenger);
    if (!title.shown) guide.update(p, player.cine || player.passenger ? null : game.arah, player.cine || hud.talking ? null : game.goal(), (x, z) => solids.floor(x, z), game.tuntun);
    game.sinema.render(dt, title.shown);
    look.render();
    if (title.shown) { tick++; return; }
    bigmap.draw();
    hud.project(camera, p, height, dt);
    if (tick % 6 === 0) { document.body.classList.toggle('numpang', !!player.passenger); document.body.classList.toggle('kemudi', !!v); input.kemudi(!!v); document.body.classList.toggle('melaju', !!v && Math.abs(v.speed) > 3); document.body.classList.toggle('aksi-sibuk', game.aksi.busy); { const t = v ? 'Turun' : 'Naik', b = byId('b-kendaraan').querySelector('span')!; if (b.textContent !== t) b.textContent = t; } byId('b-kamera').hidden = !v && !player.passenger; byId('b-payung').hidden = !!v || (atmosphere.rain < 0.05 && !player.umbrella); }
    if (tick % 6 === 0) { document.body.classList.toggle('dialog', hud.talking); document.body.classList.toggle('sibuk', game.laku.on); document.body.classList.toggle('pesanan', !!game.ojol.offer); document.body.classList.toggle('dekat', !v && fight.within(p)); }
    if (tick++ % 6 === 0) hud.update(p, player.camYaw, v ? v.yaw : actor.yaw, save, atmosphere.hour, v ? v.speed : null, atmosphere.rain);
  };
  /** Satu bingkai di dalam ruangan: kota berhenti, hanya ruangan, tamu, dan status yang berjalan. */
  const room = (dt: number, from: Input): void => {
    const p = player.position, at = game.at;
    game.update(dt, from);
    indoor.update(dt);
    if (!indoor.room) return; // baru saja keluar
    atmosphere.headlight(null, 0);
    atmosphere.update(dt, Game.CLOCK, p, 0, [], renderer, cover);
    sound.update(dt, { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: player.camYaw, rain: atmosphere.rain, night: env.night.value, people: 0, engines: [], own: null });
    look.mood(atmosphere.mood);
    look.drive(dt, null);
    game.sinema.render(dt);
    look.render();
    bigmap.draw();
    if (tick % 6 === 0) { document.body.classList.toggle('dialog', hud.talking); document.body.classList.toggle('sibuk', game.laku.on); hud.update(at, player.camYaw, actor.yaw, save, atmosphere.hour, null, atmosphere.rain); byId('jalan').textContent = indoor.id ? NAMES[indoor.id] : ''; }
    tick++;
  };
  /** Mulai bermain dari halaman depan. */
  let sudah = false;
  const begin = async (baru: boolean, mode: Mode | null = null): Promise<void> => {
    // Cerita yang belum pernah dibuka selalu mulai dari turun kereta, walau sebelumnya sudah main cepat. Tingkat dan rekor main cepat tetap.
    const awal = baru || (!mode && cerita.belum);
    if (awal) {
      const s = cerita.place('stasiun'), isi = fresh(), lama = save as unknown as Record<string, unknown>;
      if (baru || !save.mulai) { for (const k of Object.keys(lama)) if (k !== 'aksi') delete lama[k]; Object.assign(save, isi, save.aksi ? { aksi: save.aksi } : {}); }
      Object.assign(save, { x: s.x + 3, z: s.z + 1, jam: isi.jam });
    }
    if (!mode) save.mulai = true;
    title.leave(camera);
    if (!sudah) void crowd.rest().then(more).then(() => { if (!hemat) satwa.load(); });
    sudah = true; atmosphere.hour = save.jam;
    actor.root.visible = true;
    // Simpanan lama bisa berada di tanah yang sekarang sudah ada rumahnya.
    { const [a, b] = player.push(save.x, save.z, 0.55, null as never); if (!awal && Math.hypot(a - save.x, b - save.z) > 0.12) { const s = side(save.x, save.z); save.x = s.x; save.z = s.z; } }
    player.place(save.x, save.z, Math.PI / 2);
    player.camYaw = Math.PI / 2;
    chunks.update(player.position.x, player.position.z, 200);
    game.settle();
    if (save.cerita.m < 4 && !save.cerita.f.motor) own.place(workshop.x + Math.sin(workshop.yaw) * 1.9, workshop.z + Math.cos(workshop.yaw) * 1.9, workshop.yaw + Math.PI / 2); else park(own, save.x + 3, save.z);
    resize();
    if (save.baju !== 'asep') await indoor.wear(save.baju).catch(() => undefined);
    game.start();
    store(save);
    hp.badge();
    canvas.focus();
    if (mode) { game.aksi.play(mode); return; }
    if (save.cerita.m === 0 && save.cerita.s === 0) { const c = cerita.cartAt(); actor.yaw = player.camYaw = Math.atan2(c.x - player.position.x, c.z - player.position.z); }
    setTimeout(() => { if (awal) cerita.opening(); else cerita.recap(); }, 1400);
    if (awal) setTimeout(() => hud.toast(input.touch ? 'Geser sisi kiri untuk jalan, sisi kanan untuk melihat.' : 'WASD jalan, E bicara dan masuk pintu, M peta, Tab HP.', 7), 9000);
  };
  title.open();
  actor.root.visible = false;
  atmosphere.hour = 16.2;
  if (auto) { await begin(false); void susul(); }
  else {
    byId('judul').hidden = !depan!.dibuka;
    if (jatuh) { const n = byId('j-pulih'); n.hidden = false; n.textContent = 'Tadi gamenya ditutup paksa oleh HP, kemungkinan memorinya habis. Ceritamu aman dan gambarnya sudah diringankan. Tutup aplikasi lain biar lebih lega.'; }
    const misi = cerita.mission; byId('utama').classList.remove('belum');
    if (old) {
      byId('u-babak').textContent = cerita.over ? 'Cerita tamat' : `Cerita utama, misi ${save.cerita.m + 1} dari ${MISSIONS.length}`;
      byId('u-judul').textContent = misi?.title ?? 'Garut punyamu'; byId('u-isi').textContent = misi ? cerita.headline()[1] : 'Semua daerah terbuka. Kerja, balapan, dan warga selalu ada.';
      byId('u-maju').querySelector('b')!.style.width = `${Math.max((save.cerita.m / MISSIONS.length) * 100, 3)}%`; byId('j-info').textContent = `${rupiah(save.uang)} · Buku ${buku.filled}/${PENUH}`;
    }
    for (const m of MODES) { const n = save.aksi?.rekor?.[m.id], lv = game.aksi.level(m.id), el = document.querySelector<HTMLElement>(`#mode [data-mode=${m.id}] em`)!; el.innerHTML = [0, 1, 2, 3, 4].map((i) => `<i class="${i < lv ? 'lewat' : i === lv ? 'kini' : ''}"></i>`).join(''); const b = document.createElement('b'); b.textContent = game.aksi.aim2(m.id) + (n && lv >= 5 ? `. Rekor ${m.unit(n)}` : ''); el.append(b); }
  }
  bindTitle();
  let sisa = 2, tersingkap: (() => void) | null = null;
  // Pemain sudah memilih: halaman depannya tidak perlu digambar sama sekali, langsung ke tempat mainnya.
  if (depan?.berangkat) { sisa = 0; tersingkap = () => void susul(); depan.sedia(); }
  await renderer.setAnimationLoop((now: number) => {
    if (!limiter.ready(now, game.sinema.film ? 24 : settings.fps)) return;
    // Rata-ratakan sedikit supaya jeda antarbingkai yang tidak rata tidak terlihat sebagai getaran.
    const raw = Math.min(Math.max((now - last) / 1000, 0), 0.1); // jam bingkai pertama bisa lebih tua dari `last`
    pace += (raw - pace) * (Math.abs(raw - pace) > 0.02 ? 1 : 0.2);
    const dt = pace;
    worst = Math.max(worst, now - last);
    // Halaman depan tidak dinilai: yang penting saat bermain.
    if (settings.auto && mengatur && !title.shown && byId('jeda').hidden && !buku.shown && penjaga.catat((now - last) / 1000, game.sinema.film ? 24 : settings.fps)) { settings.tangga2 = penjaga.at; saveSettings(settings); applyQuality(); }
    last = now;
    if (input.take('buku') && !title.shown && !player.cine && !hud.talking) buku.toggle();
    if (mendatar && tegak()) return; // menunggu HP-nya dimiringkan
    if (!byId('jeda').hidden || buku.shown) { sound.music.update(false); return; }
    frames++;
    try { frame(dt); } catch (e) { if (sisa > 0) { sisa = 0; void renderer.setAnimationLoop(null); fail(GAGAL(e)); } throw e; }
    // Layar muat baru disingkap setelah beberapa gambar jadi: gambar pertama paling lama karena semua shader disusun di situ.
    if (look.menyusun) return; // gambarnya belum ada
    if (params.has('debug')) performance.mark('gambar');
    if (singkap > 0 && --singkap === 0) { depan?.tutup(); clearInterval(garis); const f = tersingkap; tersingkap = null; if (f) setTimeout(f, 300); }
    if (depan && sisa > 0) { tahap++; stage(); }
    if (depan && sisa > 0 && --sisa === 0) { depan.sedia(); if (!depan.menunggu) clearInterval(garis); void susul(); sound.music.prefetch('tema'); if (!input.touch && !document.activeElement?.closest('#judul, #loading')) byId(old ? 'j-lanjut' : 'j-baru').focus({ preventScroll: true }); }
    if (!title.shown) denyut(now);
    if (now - since > 500) {
      hud.drawDebug(renderer, (frames * 1000) / (now - since), worst, chunks, player.position, `warga ${crowd.people.length}, kendaraan ${traffic.drivers.length}`);
      since = now;
      frames = worst = 0;
    }
  });
  if (auto) loading.remove();
  if (import.meta.env.DEV || params.has('debug')) Object.assign(window, { game: { penjaga,  PERH: perhatian.notice, env, RenderTarget, player, chunks, renderer, world, crowd, traffic, atmosphere, game, fleet, spots, hud, frame, camera, input, decor, scene, look, guide, satwa, sentra, LAPAK, solids, shelter, nav, landmarks, luar, jalanan, singgah, life, bigmap, carts, indoor, ride, fight, cerita, hp, sound, title, DOORS, relief: (v: number) => { env.relief.value = v; } } });
  if (params.has('debug')) byId<HTMLInputElement>('show-debug').click();

  /** Papan kuota di Setelan: pilihan unduhan, angka pemakaian, dan unduh semua selagi ada WiFi. */
  function bindKuota(): void {
    const pilih = byId<HTMLSelectElement>('kuota'), all = byId<HTMLButtonElement>('kuota-unduh'), del = byId<HTMLButtonElement>('kuota-hapus'), mb = (n: number) => `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace('.', ',')} MB`; let sibuk = false;
    const tulis = (): void => {
      const s = simpanan(), awal = settings.kuota === (hemat ? 'hemat' : 'penuh');
      byId('kuota-ket').textContent = `${settings.kuota === 'hemat' ? 'Hanya mengunduh yang dibutuhkan. Lagunya versi kecil, wajah dari dekat sedikit lebih kasar, hewan kota tidak muncul.' : 'Semua warga, hewan, mobil, lagu, dan wajah paling halus.'}${awal ? '' : ' Berlaku setelah halaman dimuat ulang.'}`;
      byId('kuota-angka').textContent = `Sejak dibuka: ${mb(pakai.unduh)} dari internet, ${mb(pakai.simpan)} dari HP. Tersimpan di HP: ${mb(s.ada)}.`;
      all.disabled = sibuk || s.kurang < 1000; all.textContent = s.kurang < 1000 ? 'Semua sudah tersimpan di HP' : sibuk ? `Mengunduh, sisa ${mb(s.kurang)}` : `Unduh semua sekarang, ${mb(s.kurang)}`; del.disabled = sibuk || !s.ada;
    };
    pilih.value = settings.kuota; tulis();
    pilih.addEventListener('change', () => { settings.kuota = pilih.value as typeof settings.kuota; saveSettings(settings); tulis(); });
    all.addEventListener('click', () => { sibuk = true; tulis(); void unduhSemua(tulis).then((ok) => { sibuk = false; tulis(); if (!ok) byId('kuota-angka').textContent = 'Sebagian gagal diunduh atau HP menolak menyimpan. Coba lagi saat sinyal bagus.'; }); });
    del.addEventListener('click', () => { void hapusSimpanan().then(tulis); });
    setInterval(() => { if (!byId('setelan').hidden && !sibuk) tulis(); }, 1500);
  }
  function bindTitle(): void {
    const leave = (baru: boolean, mode: Mode | null = null) => {
      sound.speech.stop();
      byId('gelap').classList.add('tampak');
      setTimeout(() => void begin(baru, mode).then(() => { byId('gelap').classList.remove('tampak'); tahap++; singkap = 1; if (depan?.menunggu) look.susun(); }).catch((e: unknown) => { console.error(e); fail(GAGAL(e)); }), depan?.menunggu ? 0 : 480);
    };
    byId('j-lanjut').addEventListener('click', () => leave(false));
    for (const b of document.querySelectorAll<HTMLButtonElement>('#mode [data-mode]')) b.addEventListener('click', () => leave(false, b.dataset.mode as Mode));
    for (const b of document.querySelectorAll<HTMLButtonElement>('#papan [data-mode]')) b.addEventListener('click', () => { game.aksi.play(b.dataset.mode as Mode); canvas.focus(); });
    byId('papan-keliling').addEventListener('click', () => { const { asal } = game.aksi; game.aksi.roam(); if (player.vehicle) player.leave(); if (asal) Object.assign(save, asal); leave(false); });
    byId('papan-lagi').addEventListener('click', () => canvas.focus());
    const fresher = byId('j-baru');
    fresher.addEventListener('click', () => {
      // Simpanan lama tidak boleh hilang karena salah ketuk.
      if (!byId('j-lanjut').hidden && !fresher.dataset.yakin) { fresher.dataset.yakin = '1'; fresher.textContent = 'Yakin? Simpanan lama dihapus'; return; }
      leave(true);
    });
    const sheet = (id: string) => { byId(id).hidden = false; byId(`${id}-tutup`).focus(); };
    byId('j-setelan').addEventListener('click', () => sheet('setelan'));
    byId('j-kredit').addEventListener('click', () => sheet('kredit'));
    openSettings = () => sheet('setelan');
    byId('j-kuota').addEventListener('click', () => { sheet('setelan'); byId('setelan').scrollTop = 0; });
    bindKuota();
    // Menu jeda: permainan benar-benar berhenti selama terbuka.
    const pause = (on: boolean): void => { byId('jeda').hidden = !on; input.clear(); sound.halt(on); if (on) byId('jeda-lanjut').focus({ preventScroll: true }); else canvas.focus(); };
    byId('b-menu').addEventListener('click', () => pause(true));
    byId('jeda-lanjut').addEventListener('click', () => pause(false));
    byId('jeda').addEventListener('click', (e) => { if (e.target === byId('jeda')) pause(false); });
    byId('jeda-setelan').addEventListener('click', () => { pause(false); sheet('setelan'); });
    byId('jeda-home').addEventListener('click', goHome); byId('papan-home').addEventListener('click', goHome);
    byId('setelan').addEventListener('submit', (e) => e.preventDefault());
    const shut = (id: string) => { byId(id).hidden = true; if (title.shown) byId(id === 'kredit' ? 'j-kredit' : 'j-setelan').focus(); else canvas.focus(); };
    for (const id of ['setelan', 'kredit']) byId(`${id}-tutup`).addEventListener('click', () => shut(id));
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && !byId('jeda').hidden) { pause(false); return; }
      if (e.code === 'Escape' && buku.shown) { buku.toggle(false); return; }
      if (e.code === 'Escape' && !title.shown && !cerita.film.on && !player.cine && !hud.talking && !bigmap.shown && ['setelan', 'kredit', 'kuitansi', 'papan', 'hp'].every((id) => byId(id).hidden)) { pause(true); return; }
      if (e.code === 'Escape') for (const id of ['setelan', 'kredit']) if (!byId(id).hidden) shut(id);
      if (!title.shown || !/^Arrow/.test(e.code)) return;
      const list = [...document.querySelectorAll<HTMLButtonElement>('#judul button:not([hidden])')], i = list.indexOf(document.activeElement as HTMLButtonElement);
      list[(i + (/Down|Right/.test(e.code) ? 1 : -1) + list.length) % list.length]?.focus();
    });
  }
  function toggleUmbrella(): void {
    if (indoor.room || player.passenger) return;
    if (player.vehicle) { hud.toast('Turun dulu untuk membuka payung.'); return; }
    player.umbrella = !player.umbrella;
    byId('b-payung').setAttribute('aria-pressed', String(player.umbrella));
  }
  function photo(on: boolean): void {
    player.free = on;
    document.body.classList.toggle('foto', on);
    byId('foto').hidden = !on;
    byId('hp').hidden = true;
    if (!on) resize();
  }
  function phone(): void { if (!title.shown && !player.cine && !game.laku.on) hp.toggle(); }
  function bindPhone(): void {
    byId('foto-tutup').addEventListener('click', () => photo(false));
    byId('hasil-tutup').addEventListener('click', () => { byId('hasil').hidden = true; });
    byId('foto-jepret').addEventListener('click', () => {
      look.render();
      const image = byId('hasil').querySelector('img')!;
      image.src = canvas.toDataURL('image/jpeg', 0.92);
      const note = life.snap(camera);
      byId('hasil-info').textContent = note;
      hp.addPhoto(canvas, note); buku.snap(canvas, player.position.x, player.position.z); game.kejadian.shot();
      byId('hasil').hidden = false;
      sound.click();
    });
    addEventListener('keydown', (e) => { if (hud.talking && /^Digit[1-9]$/.test(e.code)) hud.choose(Number(e.code[5]) - 1); });
    const music = byId<HTMLInputElement>('musik');
    music.checked = sound.music.on = settings.music;
    const musicOn = (on: boolean): void => { settings.music = sound.music.on = music.checked = on; saveSettings(settings); for (const id of ['j-musik', 'jeda-musik']) { byId(id).querySelector('span')!.textContent = `Musik: ${on ? 'nyala' : 'mati'}`; byId(id).setAttribute('aria-pressed', String(on)); } if (!on) byId('lagu').hidden = true; };
    musicOn(settings.music);
    music.addEventListener('change', () => musicOn(music.checked));
    for (const id of ['j-musik', 'jeda-musik']) byId(id).addEventListener('click', () => { sound.start(); musicOn(!settings.music); });
    // Nama lagu muncul sebentar tiap berganti; kalau browser menahan suaranya, katakan apa adanya.
    const pill = byId('lagu'); let hide = 0, held = 0;
    sound.music.onSong = (t) => { if (!t) return; pill.textContent = `♪ ${t}`; pill.hidden = false; clearTimeout(hide); hide = window.setTimeout(() => { pill.hidden = true; }, 4500); };
    setInterval(() => { held = sound.blocked && !document.hidden ? held + 1 : 0; if (held === 2) { pill.textContent = 'Suara ditahan browser. Ketuk layar.'; pill.hidden = false; clearTimeout(hide); } else if (!held && pill.textContent?.startsWith('Suara')) { pill.hidden = true; pill.textContent = ''; } }, 1000);
    addEventListener('keydown', (e) => { if (e.code === 'Escape' && bigmap.shown) bigmap.toggle(false); });
    const quality = byId<HTMLSelectElement>('quality'), fps = byId<HTMLSelectElement>('fps'), volume = byId<HTMLInputElement>('volume');
    quality.value = settings.auto ? 'auto' : settings.quality;
    fps.value = String(settings.fps);
    volume.value = String(settings.volume);
    quality.addEventListener('change', () => { settings.auto = quality.value === 'auto'; if (!settings.auto) settings.quality = quality.value as Quality; else penjaga.abaikan(3); saveSettings(settings); applyQuality(); });
    const style = byId<HTMLSelectElement>('gaya'), strength = byId<HTMLInputElement>('pekat'), bright = byId<HTMLInputElement>('terang');
    style.value = settings.style; strength.value = String(settings.strength); bright.value = String(settings.brightness);
    const tone = () => { settings.style = style.value as Style; settings.strength = Number(strength.value); settings.brightness = Number(bright.value); look.style = settings.style; look.strength = settings.strength; look.brightness = settings.brightness; saveSettings(settings); };
    for (const q of [style, strength, bright]) q.addEventListener('input', tone);
    fps.addEventListener('change', () => { settings.fps = fps.value === '30' ? 30 : 60; saveSettings(settings); });
    for (const [id, key, set] of [['v-musik', 'musicVolume', (v: number) => { sound.music.volume = v; }]] as const) { const el = byId<HTMLInputElement>(id); el.value = String(settings[key]); el.addEventListener('input', () => { settings[key] = Number(el.value); set(settings[key]); saveSettings(settings); }); }
    volume.addEventListener('input', () => { settings.volume = Number(volume.value); sound.setVolume(settings.volume); saveSettings(settings); });
    const check = (id: string, apply: (on: boolean) => void) => byId<HTMLInputElement>(id).addEventListener('change', (e) => apply((e.target as HTMLInputElement).checked));
    byId('bebaskan').addEventListener('click', () => { if (indoor.room || player.cine || title.shown) return; if (player.vehicle) player.leave(); const s = side(player.position.x, player.position.z); player.place(s.x, s.z, s.yaw); player.camYaw = s.yaw; game.settle(); byId('setelan-tutup').click(); hud.toast('Asep pindah ke jalan terdekat', 2.5); });
    { const e = byId<HTMLInputElement>('efek-darah'); e.checked = settings.darah; check('efek-darah', (on) => { game.berdarah = settings.darah = on; saveSettings(settings); }); }
    { const e = byId<HTMLInputElement>('efek-sinema'); e.checked = settings.sinema; check('efek-sinema', (on) => { game.sinema.on = settings.sinema = on; saveSettings(settings); }); }
    { const e = byId<HTMLSelectElement>('rute'); e.value = settings.rute; e.addEventListener('change', () => { game.rute = settings.rute = e.value as Rute; saveSettings(settings); }); }
    for (const [id, key] of [['efek-blur', 'blur'], ['efek-pantul', 'pantul']] as const) { byId<HTMLInputElement>(id).checked = settings[key]; check(id, (on) => { settings[key] = on; look.blur = settings.blur; look.reflections = settings.pantul; saveSettings(settings); }); }
    check('show-peaks', (on) => { hud.labels.hidden = !on; });
    check('show-debug', (on) => { hud.debug.hidden = !on; });
    check('show-estimates', (on) => { estimateView.value = on ? 1 : 0; byId('legend').hidden = !on; });
  }
}

const pt = (p: { x: number; z: number }) => ({ x: p.x, z: p.z });
const triples = (d: number[]) => Array.from({ length: d.length / 3 }, (_, i) => ({ x: d[i * 3], z: d[i * 3 + 1] }));
const each = (d: number[], front: number, y: number) => Array.from({ length: d.length / 3 }, (_, i) => ({ x: d[i * 3] + Math.sin(d[i * 3 + 2]) * front, y, z: d[i * 3 + 1] + Math.cos(d[i * 3 + 2]) * front }));

if (!bungkus()) start().catch((error: unknown) => {
  console.error(error);
  fail(GAGAL(error));
});
