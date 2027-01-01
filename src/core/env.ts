import { Color, Vector3, Vector4 } from 'three/webgpu';
import { uniform } from 'three/tsl';

/** Keadaan dunia yang dibaca semua material. Diubah oleh Atmosphere saja. */
export const env = {
  sun: uniform(new Vector3(0.6, 0.6, -0.3)),
  /** 0 siang, 1 malam: menyalakan lampu dan jendela. */
  night: uniform(0),
  /** 0 kering, 1 basah kuyup. */
  wet: uniform(0),
  /** Derasnya hujan saat ini 0-1. */
  rain: uniform(0),
  /** Pemain sebagai penahan hujan: xyz = puncak kepala atau payung, w = jari-jari. */
  shield: uniform(new Vector4(0, -1000, 0, 0.2)),
  /** 0 badan, 1 payung. */
  shieldKind: uniform(0),
  horizon: uniform(new Color(0xa9c0d0)),
  zenith: uniform(new Color(0x3f77b5)),
  glow: uniform(new Color(0xffe3b8)),
  sunDisk: uniform(1),
  haze: uniform(0.000045),
  dust: uniform(0.3),
  time: uniform(0),
  /** Bagian langit malam dan mendung yang menggantikan langit cerah, 0-1. */
  dull: uniform(0),
  /** Kedalaman jendela dan ruangan di balik kaca: 0 mati (kualitas rendah), 1 nyala. */
  relief: uniform(1),
  /** Cahaya adegan untuk orang dan hewan: lampu utama lembut dari samping kamera, dan cahaya tepi dari belakang. */
  key: uniform(new Vector3(0.5, 0.6, 0.6)), keyTone: uniform(new Color(0, 0, 0)),
  rim: uniform(new Vector3(-0.5, 0.5, -0.7)), rimTone: uniform(new Color(0, 0, 0)),
  /** Pusat sorotan (xyz) dan 1/jari-jarinya; w = 0 berarti di mana saja. */
  stage: uniform(new Vector4(0, 0, 0, 0)),
  /** Pantulan cahaya dari tanah ke dagu dan bawah lengan. */
  bounce: uniform(new Color(0, 0, 0)),
  /** Tutupan awan 0-1. */
  cloud: uniform(0.42),
  cloudLit: uniform(new Color(0xffffff)),
  cloudShade: uniform(new Color(0x9fb0c4)),
};
