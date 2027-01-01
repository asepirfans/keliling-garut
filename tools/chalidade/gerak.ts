/**
 * Gerakan dari pustaka chalidade (rekaman CMU) ke rangka game.
 * node tools/chalidade/gerak.ts <folder glb mentah> : public/models/gerak4_{m,f}.glb dan src/actor/gerak4_{m,f}.json
 */
import { writeFileSync } from 'node:fs';
import { Document, type Animation } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { reorder, resample } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { Quaternion, Vector3 } from 'three';
import { fit, io, repose, rigOf } from './rangka.ts';

const raw = process.argv[2], FPS = 30, dir = process.env.KELUAR ?? 'public/models', json = process.env.KELUAR ?? 'src/actor';
/**
 * nama di game: klip asal. Nama yang sama dengan klip lama (idle, walk, sit, ...) menggantikannya.
 * `awal`: gerak sekali jalan yang mulai dari titik nol; `duduk`: pinggul disamakan dengan tinggi jok di game.
 */
const COMMON: Record<string, string> = { idle: 'Idle', walk: 'Walk', lari: 'Run', jump: 'Jump', wave: 'Wave', joget: 'Dance', punch: 'Punch', kick: 'Kick', kena: 'HitReact', fall: 'Fall', getup: 'GetUp', angkat: 'HandsUp', motor: 'RideScooter', trail: 'RideTrail', bonceng: 'RidePillion', kayuh: 'Pedal', setir: 'Drive', sit: 'SitIdle', sit_down: 'SitDown', stand_up: 'StandUp' };
const FROM_ZERO = new Set(['jump', 'punch', 'kick', 'kena', 'fall', 'getup', 'sit_down', 'stand_up', 'wave']), SIT = 0.655;
const SETS: Record<'m' | 'f', [string, Record<string, string>][]> = {
  m: [['pemuda', COMMON], ['tukang-parkir', { arah: 'Direct' }], ['bapak-petani', { salam: 'Greet' }]],
  f: [['mbak-hijab', COMMON], ['ibu', { salam: 'Greet' }], ['ibu-kos', { arah: 'Scold' }]],
};
for (const sex of ['m', 'f'] as const) {
  const ref = rigOf(await io.read(`tools/chalidade/rangka/${sex}.glb`)), names = [...ref.keys()], out = new Document(), buf = out.createBuffer(), scene = out.createScene('gerak'), nodes = new Map(names.map((n) => [n, out.createNode(n)])), info: Record<string, object> = {}; let low = 0.58;
  for (const [n, b] of ref) if (b.parent) nodes.get(b.parent)!.addChild(nodes.get(n)!); else scene.addChild(nodes.get(n)!);
  for (const [asset, clips] of SETS[sex]) {
    const doc = await io.read(`${raw}/${asset}.glb`), src = rigOf(doc), turn = repose(src, ref), eye = src.get('Head')!.p.clone(), { rig } = fit(src, ref, { LeftEye: eye, RightEye: eye }), hip = rig.get('Hips')!.p.y;
    for (const [name, from] of Object.entries(clips)) {
      const anim: Animation | undefined = doc.getRoot().listAnimations().find((a) => a.getName() === from); if (!anim) { console.warn('tidak ada', asset, from); continue; }
      const ex = anim.getExtras() as { duration: number; speed?: number }, T = ex.duration, n = Math.round(T * FPS) + 1;
      const track = new Map<string, (t: number) => number[]>();
      for (const c of anim.listChannels()) {
        const s = c.getSampler()!, t = s.getInput()!.getArray()!, o = s.getOutput()!, k = `${c.getTargetNode()!.getName()}.${c.getTargetPath()}`;
        track.set(k, (at) => { let i = 0; while (i < t.length - 2 && t[i + 1] < at) i++; const f = t.length < 2 ? 0 : Math.min(Math.max((at - t[i]) / (t[i + 1] - t[i]), 0), 1), a = o.getElement(i, []) as number[], b = o.getElement(Math.min(i + 1, t.length - 1), []) as number[]; if (a.length === 4) return new Quaternion(...(a as [number, number, number, number])).slerp(new Quaternion(...(b as [number, number, number, number])), f).toArray(); return a.map((v, q) => v + (b[q] - v) * f); });
      }
      const rot = names.map(() => new Float32Array(n * 4)), pos = new Float32Array(n * 3), order = [...src.keys()];
      for (let f = 0; f < n; f++) {
        const at = Math.min(f / FPS, T), W = new Map<string, Quaternion>(), G = new Map<string, Quaternion>();
        for (const b of order) { const q = track.get(`${b}.rotation`), l = q ? new Quaternion(...(q(at) as [number, number, number, number])) : new Quaternion(), p = src.get(b)!.parent; W.set(b, p ? W.get(p)!.clone().multiply(l) : l); }
        // Dunia sumber -> dunia game: urungkan pose A, lalu pasang arah diam tulang game.
        names.forEach((b) => { const s = W.get(b) ?? W.get('Head')!; G.set(b, s.clone().multiply(turn.get(b)!.clone().invert()).multiply(ref.get(b)!.q)); });
        names.forEach((b, i) => { const p = ref.get(b)!.parent, q = p ? G.get(p)!.clone().invert().multiply(G.get(b)!) : G.get(b)!; const prev = f ? new Quaternion().fromArray(rot[i], (f - 1) * 4) : null; if (prev && prev.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w); q.normalize().toArray(rot[i], f * 4); });
        const h = track.get('Hips.translation'), v = h ? new Vector3(...(h(at) as [number, number, number])) : src.get('Hips')!.p.clone();
        pos.set([v.x / hip, v.y / hip, v.z / hip], f * 3);
      }
      const c0 = FROM_ZERO.has(name) ? [pos[0], pos[2]] : name === 'sit' || name === 'idle' ? [0, 2].map((a) => { let q = 0; for (let f = 0; f < n; f++) q += pos[f * 3 + a]; return q / n; }) : [0, 0];
      for (let f = 0; f < n; f++) { pos[f * 3] -= c0[0]; pos[f * 3 + 2] -= c0[1]; }
      if (name === 'sit') { let q = 0; for (let f = 0; f < n; f++) q += pos[f * 3 + 1] / n; low = q; for (let f = 0; f < n; f++) pos[f * 3 + 1] += SIT - q; }
      if (name === 'sit_down' || name === 'stand_up') for (let f = 0; f < n; f++) pos[f * 3 + 1] += (SIT - low) * Math.min(Math.max((1 - pos[f * 3 + 1]) / (1 - low), 0), 1);
      if (name === 'jump') {
        // Tinggi loncatan dihitung fisika game: di klip badannya diturunkan sampai kaki menyentuh tanah.
        const feet = Array.from({ length: n }, (_, f) => { let y = 9; for (const s of ['Left', 'Right']) { const at: string[] = []; for (let b: string | null = `${s}ToeBase`; b; b = rig.get(b)!.parent) at.unshift(b); const p = new Vector3(0, pos[f * 3 + 1] * hip, 0), q = new Quaternion(); at.forEach((b, i) => { if (i) p.add(rig.get(b)!.p.clone().sub(rig.get(at[i - 1])!.p).applyQuaternion(rig.get(at[i - 1])!.q.clone().invert()).applyQuaternion(q)); q.multiply(new Quaternion().fromArray(rot[names.indexOf(b)], f * 4)); }); y = Math.min(y, p.y); } return y; }), rest = feet[0];
        const off = feet.findIndex((y) => y > rest + 0.05), on = feet.findLastIndex((y) => y > rest + 0.05); console.log('  loncat: lepas', (off / FPS).toFixed(2), 'mendarat', (on / FPS).toFixed(2), 'tinggi', (Math.max(...feet) - rest).toFixed(2));
        for (let f = 0; f < n; f++) pos[f * 3 + 1] -= Math.max(feet[f] - rest, 0) / hip;
      }
      const times = out.createAccessor().setType('SCALAR').setArray(Float32Array.from({ length: n }, (_, f) => Math.min(f / FPS, T))).setBuffer(buf), a = out.createAnimation(name);
      const put = (node: string, path: 'rotation' | 'translation', data: Float32Array<ArrayBuffer>, type: 'VEC4' | 'VEC3') => { const s = out.createAnimationSampler().setInput(times).setOutput(out.createAccessor().setType(type).setArray(data).setBuffer(buf)); a.addSampler(s).addChannel(out.createAnimationChannel().setTargetNode(nodes.get(node)!).setTargetPath(path).setSampler(s)); };
      names.forEach((b, i) => put(b, 'rotation', rot[i] as Float32Array<ArrayBuffer>, 'VEC4')); put('Hips', 'translation', pos, 'VEC3');
      info[name] = { speed: Math.round(((ex.speed ?? 0) / hip) * 1000) / 1000, duration: Math.round(T * 1000) / 1000 };
    }
  }
  await out.transform(resample({ tolerance: 2e-4 }), reorder({ encoder: MeshoptEncoder }));
  for (const an of out.getRoot().listAnimations()) for (const c of an.listChannels()) if (c.getTargetPath() === 'rotation') { const o = c.getSampler()!.getOutput()!; const f = o.getArray()!; if (f instanceof Float32Array) o.setArray(Int16Array.from(f, (v) => Math.round(v * 32767))).setNormalized(true); }
  out.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(`${dir}/gerak4_${sex}.glb`, out);
  writeFileSync(`${json}/gerak4_${sex}.json`, JSON.stringify(info));
  console.log(sex, Object.entries(info).map(([k, v]) => `${k} ${JSON.stringify(v)}`).join(' '));
}
