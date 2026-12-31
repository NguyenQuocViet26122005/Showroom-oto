/** Limit the multisampled buffer on large screens, and leave some headroom for
 * supersampling fine trim on 1x screens. */
export function bestRatio(width: number, height: number, dpr: number) {
  return Math.min(Math.max(1.6, dpr), width < 700 ? 2.5 : 2, Math.sqrt(3_600_000 / (width * height)));
}

/** Time between frames to aim for: that of the screen, up to 120 pictures a second. */
const FASTEST = 1000 / 120;

/** One resolution for a moving and a resting car, so it never softens as it turns.
 * A device that cannot keep up with its own screen gives up the supersampling once,
 * at the next pause, and never goes below its own screen (up to 2x). */
export class Sharpness {
  private beat = 1000 / 60;
  private slow = 0;
  private eased = false;

  ratio(width: number, height: number, dpr: number) {
    const best = bestRatio(width, height, dpr);
    return this.eased ? Math.min(best, Math.max(1, Math.min(dpr, 2))) : best;
  }

  /** Learns how often the screen refreshes, from frames that have nothing to draw. */
  listen(elapsed: number) {
    if (elapsed > 3) this.beat = Math.max(FASTEST, Math.min(this.beat, elapsed));
  }

  /** Feed it the time between moving frames. */
  sample(elapsed: number) {
    // A long gap is a pause between drags or one upload, not a slow device.
    // Adds up when more than one frame in four is late.
    if (elapsed > 100) this.slow = 0;
    else this.slow = elapsed > this.beat * 1.4 ? this.slow + 3 : Math.max(0, this.slow - 1);
  }

  /** Ask at rest: resizing costs a frame. True once, when the ratio should be read again. */
  ease() {
    if (this.eased || this.slow < 45) return false;
    return this.eased = true;
  }
}
