import { BoxGeometry, CanvasTexture, Mesh, MeshBasicNodeMaterial, SRGBColorSpace } from 'three/webgpu';

const W = 192, H = 108;
export const CHANNELS = ['berita', 'bola', 'dapur', 'iklan'] as const;
/** Siaran TV sederhana yang digambar di kanvas: berita, sepak bola, acara masak, dan iklan. */
export class Acara {
  readonly mesh: Mesh;
  channel = 0;
  private readonly g: CanvasRenderingContext2D;
  private readonly map: CanvasTexture;
  private t = 0;
  private next = 0;
  constructor(w: number, h: number) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    this.g = c.getContext('2d')!;
    this.map = new CanvasTexture(c); this.map.colorSpace = SRGBColorSpace;
    this.mesh = new Mesh(new BoxGeometry(w, h, 0.01), new MeshBasicNodeMaterial({ map: this.map }));
    this.update(0.01);
  }
  update(dt: number): void {
    this.t += dt;
    if (this.t < this.next) return;
    this.next = this.t + 0.1;
    const { g, t } = this, disc = (x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }, rect = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, say = (s: string, x: number, y: number, z: number, c = '#fff') => { g.fillStyle = c; g.font = `700 ${z}px system-ui, sans-serif`; g.fillText(s, x, y); };
    switch (CHANNELS[this.channel % CHANNELS.length]) {
      case 'berita': {
        rect(0, 0, W, H, '#17427a'); for (let i = 0; i < 6; i++) rect((i * 40 + t * 9) % 240 - 40, 0, 16, H, '#1e4f8f');
        rect(108, 14, 72, 46, '#cfe2ee'); g.fillStyle = '#5b8a63'; g.beginPath(); g.moveTo(108, 60); g.lineTo(136, 28); g.lineTo(150, 42); g.lineTo(164, 30); g.lineTo(180, 60); g.fill();
        disc(56, 40, 13, '#c98f68'); disc(56, 34, 13, '#231a15'); disc(56, 43, 11, '#c98f68'); rect(50, 47, 12, 2 + Math.abs(Math.sin(t * 11)) * 2.5, '#7a2f2a'); g.fillStyle = '#2b2f3a'; g.beginPath(); g.moveTo(30, 90); g.quadraticCurveTo(56, 48, 82, 90); g.fill();
        rect(20, 76, 78, 14, '#d9dde2'); rect(0, 90, W, 18, '#b3211f'); const line = 'KABAR GARUT   Kereta penuh akhir pekan   Sore berpeluang hujan   Harga cabai naik   '; const w = 430; say(line + line, 4 - ((t * 26) % w), 103, 11); break;
      }
      case 'bola': {
        for (let i = 0; i < 8; i++) rect(i * 24, 0, 24, H, i % 2 ? '#3c8a3c' : '#358035'); g.strokeStyle = '#e9f2e4'; g.lineWidth = 1.5; g.strokeRect(8, 8, W - 16, H - 16); g.beginPath(); g.moveTo(96, 8); g.lineTo(96, 100); g.stroke(); g.beginPath(); g.arc(96, 54, 16, 0, 7); g.stroke();
        const bx = 96 + Math.sin(t * 0.7) * 66, by = 54 + Math.sin(t * 1.13) * 32;
        for (let i = 0; i < 14; i++) { const k = i * 2.4, x = 96 + Math.sin(k + t * 0.3) * 70 * ((i % 5) / 7 + 0.3) + (bx - 96) * 0.25, y = 54 + Math.cos(k * 1.3 + t * 0.4) * 36; disc(x, y, 3.2, i % 2 ? '#1c4fc0' : '#d8322c'); disc(x, y - 3.4, 1.6, '#c98f68'); }
        disc(bx, by, 2.2, '#fff'); rect(6, 4, 62, 12, '#10151c'); say(`BIRU 1  MERAH ${Math.floor(t / 47) % 3}`, 9, 13, 8); break;
      }
      case 'dapur': {
        rect(0, 0, W, H, '#e9d8b4'); rect(0, 74, W, 34, '#9c6b3f'); for (let i = 0; i < 9; i++) rect(i * 22, 6, 20, 26, i % 2 ? '#d5e2d6' : '#c3d5ca');
        g.fillStyle = '#23262a'; g.beginPath(); g.ellipse(96, 72, 46, 13, 0, 0, 7); g.fill(); g.fillStyle = '#a8641c'; g.beginPath(); g.ellipse(96, 70, 39, 9, 0, 0, 7); g.fill();
        for (let i = 0; i < 5; i++) { const x = 68 + i * 14, y = 62 + Math.sin(t * 3 + i) * 2; g.fillStyle = '#7a3f16'; g.beginPath(); g.ellipse(x, y, 6, 8, 0, 0, 7); g.fill(); }
        for (let i = 0; i < 10; i++) disc(62 + ((i * 37 + t * 20) % 70), 70 + (i % 3) * 2, 1.2, '#f0d08a'); for (let i = 0; i < 4; i++) { g.globalAlpha = 0.25; disc(74 + i * 15 + Math.sin(t + i) * 5, 48 - ((t * 14 + i * 12) % 40), 8, '#fff'); g.globalAlpha = 1; }
        rect(0, 92, W, 16, '#8a2a22'); say('Dapur Emak: Burayot', 6, 104, 11); break;
      }
      default: {
        const k = (t * 0.25) % 1; rect(0, 0, W, H, `hsl(${(Math.floor(t / 4) * 67) % 360} 62% 46%)`); g.save(); g.translate(96, 46); g.rotate(Math.sin(t * 2) * 0.12); rect(-13, -26, 26, 48, '#fff'); rect(-13, -8, 26, 16, '#e0342c'); rect(-6, -34, 12, 9, '#2b6cc4'); g.restore();
        g.textAlign = 'center'; say(k < 0.5 ? 'SABUN SEGER' : 'DISKON 50%', 96, 96, 18 + Math.sin(t * 6) * 1.5); g.textAlign = 'left';
      }
    }
    this.map.needsUpdate = true;
  }
  dispose(): void { this.map.dispose(); (this.mesh.material as MeshBasicNodeMaterial).dispose(); this.mesh.geometry.dispose(); }
}
