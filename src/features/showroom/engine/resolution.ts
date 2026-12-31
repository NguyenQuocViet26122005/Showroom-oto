/** Limit the multisampled buffer on large screens. Leave some headroom for
 * supersampling fine trim on 1x screens once the car comes to rest. */
export function stillRatio(width: number, height: number, dpr: number) {
  return Math.min(Math.max(1.6, dpr), width < 700 ? 2.5 : 2, Math.sqrt(3_600_000 / (width * height)));
}

/** Respond to sustained slow frames, not one texture upload or a pause between drags. */
export class MotionResolution {
  private slow = 0;
  private scale = 1;

  sample(elapsed: number, full: number, dpr: number) {
    if (elapsed > 100) this.reset();
    else this.slow = elapsed > 22 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow >= 5) {
      this.scale = Math.max(0.6, this.scale * 0.8);
      this.slow = 0;
    }
    const native = Math.min(full, dpr);
    return Math.min(native, Math.max(0.75, native * this.scale));
  }

  reset() {
    this.slow = 0;
    this.scale = 1;
  }
}
