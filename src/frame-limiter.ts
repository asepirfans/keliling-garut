/** Kunci FPS di layar dengan laju segar berapa pun: true kalau frame ini harus digambar. */
export class FrameLimiter {
  private due = 0;

  ready(now: number, fps: number): boolean {
    if (now < this.due - 2) return false; // toleransi 2 ms untuk jitter vsync
    const interval = 1000 / fps;
    this.due = Math.max(this.due + interval, now - interval);
    return true;
  }
}
