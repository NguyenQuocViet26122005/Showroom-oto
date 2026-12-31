/** Limit the multisampled buffer on large screens, and leave some headroom for
 * supersampling fine trim on 1x screens. */
export function bestRatio(width: number, height: number, dpr: number) {
  return Math.min(Math.max(1.6, dpr), width < 700 ? 2.5 : 2, Math.sqrt(3_600_000 / (width * height)));
}

/** One resolution for a moving and a resting car, so it never softens as it turns.
 * Resizing the buffer mid-turn also costs a whole frame. A device that stays slow
 * gives up the supersampling once, and never goes below its own screen (up to 2x). */
export class Sharpness {
  private slow = 0;
  private eased = false;

  ratio(width: number, height: number, dpr: number) {
    const best = bestRatio(width, height, dpr);
    return this.eased ? Math.min(best, Math.max(1, Math.min(dpr, 2))) : best;
  }

  /** Feed it the time between moving frames. True once, when the ratio should be read again. */
  sample(elapsed: number) {
    if (this.eased) return false;
    // A long gap is a pause between drags or one upload, not a slow device.
    // Adds up when more than one frame in four is late.
    if (elapsed > 100) this.slow = 0;
    else this.slow = elapsed > 22 ? this.slow + 3 : Math.max(0, this.slow - 1);
    this.eased = this.slow >= 45;
    return this.eased;
  }
}
