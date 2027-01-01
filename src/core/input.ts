/** Papan ketik, mouse, dan sentuh menjadi satu keadaan yang sama. */
const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
export type Press = 'aksi' | 'kendaraan' | 'klakson' | 'hp' | 'foto' | 'payung' | 'peta' | 'pukul' | 'tendang' | 'duduk' | 'terima' | 'kamera' | 'ganti' | 'jalan' | 'buku' | 'usil' | 'rute';
const KEYS: Record<string, Press> = { KeyE: 'aksi', Enter: 'aksi', KeyF: 'kendaraan', KeyH: 'klakson', KeyM: 'peta', Tab: 'hp', KeyP: 'foto', KeyU: 'payung', KeyJ: 'pukul', KeyK: 'tendang', KeyC: 'duduk', KeyY: 'terima', KeyV: 'kamera', KeyG: 'ganti', KeyT: 'jalan', KeyB: 'buku', KeyX: 'usil', KeyN: 'rute' };

export class Input {
  right = 0; ahead = 0; run = false; brake = false; up = 0;
  /** Lompat diminta; dibaca lalu dihapus Player. */
  jump = false;
  /** Tombol tangkis ditahan. */
  block = false;
  /** Geseran pandangan sejak dibaca terakhir (radian). */
  lookX = 0; lookY = 0; zoom = 0;
  /** Detik sejak pandangan terakhir digeser. */
  idleLook = 9;
  readonly touch = matchMedia('(pointer: coarse)').matches;
  private readonly keys = new Set<string>();
  private readonly pressed = new Set<Press>();
  private readonly stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 };
  private look = { id: -1, x: 0, y: 0 };
  private runTouch = false;
  private brakeTouch = false;
  private gasTouch = false;
  /** Di atas kendaraan: analog hanya membelokkan, gas dan rem punya pedal sendiri. */
  setir = false;
  private blockTouch = false;
  onFirst: (() => void) | null = null;
  /** Ganti cara pegang saat naik atau turun kendaraan. */
  kemudi(on: boolean): void {
    on &&= this.touch; if (on === this.setir) return;
    this.setir = on; this.gasTouch = this.brakeTouch = this.runTouch = false; this.stick.dx = this.stick.dy = 0; el('stick').classList.toggle('setir', on); this.draw();
  }

  constructor(canvas: HTMLCanvasElement) {
    const first = () => { this.onFirst?.(); };
    addEventListener('pointerdown', first);
    addEventListener('keydown', (e) => {
      first();
      if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space' || e.code === 'Tab')) return;
      if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault();
      if (!e.repeat && KEYS[e.code]) this.pressed.add(KEYS[e.code]);
      if (!e.repeat && e.code === 'Space') this.jump = true;
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('wheel', (e) => { this.zoom += Math.sign(e.deltaY); }, { passive: true });

    const turn = (dx: number, dy: number, k: number) => { this.lookX += dx * k; this.lookY += dy * k; this.idleLook = 0; };
    canvas.addEventListener('pointerdown', (e) => {
      canvas.focus();
      if (e.pointerType === 'mouse') {
        // Penguncian kursor bisa ditolak di dalam bingkai; seret tetap berfungsi.
        if (document.pointerLockElement === canvas) this.pressed.add(e.button === 2 ? 'tendang' : 'pukul');
        if (document.pointerLockElement !== canvas) void Promise.resolve(canvas.requestPointerLock?.()).catch(() => undefined);
      }
      canvas.setPointerCapture(e.pointerId);
      if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.42 && this.stick.id < 0) { Object.assign(this.stick, { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }); this.draw(); }
      else if (this.look.id < 0) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointermove', (e) => {
      if (document.pointerLockElement === canvas) { turn(e.movementX, e.movementY, 0.0024); return; }
      if (e.pointerId === this.stick.id) {
        const x = (e.clientX - this.stick.x) / (this.setir ? 58 : 52), y = this.setir ? 0 : (e.clientY - this.stick.y) / 52, l = Math.max(1, Math.hypot(x, y));
        this.stick.dx = x / l; this.stick.dy = y / l;
        this.draw();
      } else if (e.pointerId === this.look.id) {
        turn(e.clientX - this.look.x, e.clientY - this.look.y, e.pointerType === 'touch' ? 0.0062 : 0.004);
        this.look.x = e.clientX; this.look.y = e.clientY;
      }
    });
    const release = (e: PointerEvent) => {
      if (e.pointerId === this.stick.id) { Object.assign(this.stick, { id: -1, dx: 0, dy: 0 }); this.draw(); }
      if (e.pointerId === this.look.id) this.look.id = -1;
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    for (const [id, p] of [['b-aksi', 'aksi'], ['b-kendaraan', 'kendaraan'], ['b-klakson', 'klakson'], ['b-hp', 'hp'], ['b-foto', 'foto'], ['b-payung', 'payung'], ['b-kamera', 'kamera'], ['b-peta', 'peta'], ['peta', 'peta'], ['b-pukul', 'pukul'], ['b-tendang', 'tendang'], ['b-tinju', 'pukul'], ['b-barang', 'tendang'], ['b-seruduk', 'ganti'], ['b-usil', 'usil'], ['b-rute', 'rute']] as const) {
      el(id).addEventListener('click', () => { this.pressed.add(p); if (!this.touch) canvas.focus(); });
    }
    const hold = (id: string, set: (on: boolean) => void) => {
      const b = el(id);
      b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); b.classList.add('ditekan'); set(true); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(t, () => { b.classList.remove('ditekan'); set(false); });
    };
    hold('b-lari', (on) => { this.runTouch = on; });
    hold('b-turbo', (on) => { this.runTouch = on; });
    hold('b-gas', (on) => { this.gasTouch = on; });
    hold('b-rem', (on) => { this.brakeTouch = on; });
    hold('b-tangkis', (on) => { this.blockTouch = on; });
    el('b-lompat').addEventListener('click', () => { this.jump = true; });
  }

  take(p: Press): boolean { return this.pressed.delete(p); }
  clear(): void { this.pressed.clear(); }

  poll(dt: number): void {
    const k = (...c: string[]) => (c.some((q) => this.keys.has(q)) ? 1 : 0);
    this.idleLook += dt;
    this.right = Math.min(Math.max(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + this.stick.dx, -1), 1);
    this.ahead = Math.min(Math.max(k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') - this.stick.dy, -1), 1);
    if (this.setir) {
      // Halus di tengah, penuh di ujung. Turbo sekaligus menginjak gas; rem yang ditahan saat sudah berhenti = mundur.
      const x = this.stick.dx; this.right = Math.min(Math.max(k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + Math.sign(x) * Math.abs(x) ** 1.35, -1), 1);
      this.ahead = this.brakeTouch ? -1 : this.gasTouch || this.runTouch ? 1 : k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown');
    }
    this.run = !!k('ShiftLeft', 'ShiftRight') || this.runTouch;
    this.brake = !!k('Space') || (this.brakeTouch && !this.setir);
    this.up = k('KeyE') - k('KeyQ');
    this.block = !!k('KeyL', 'KeyQ') || this.blockTouch;
  }

  private draw(): void {
    const s = el('stick');
    const lepas = this.stick.id < 0;
    s.style.display = lepas && !this.setir ? 'none' : 'block'; s.classList.toggle('diam', lepas);
    s.style.left = lepas ? '' : `${this.stick.x}px`;
    s.style.top = lepas ? '' : `${this.stick.y}px`;
    (s.firstElementChild as HTMLElement).style.transform = `translate(${this.stick.dx * 45}px, ${this.stick.dy * 45}px)`;
  }
}
