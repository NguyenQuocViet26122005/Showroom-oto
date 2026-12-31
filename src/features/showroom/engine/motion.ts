/** Framing in metres for the stacked viewer. Allow more room broadside,
 * and compensate for the nearer end appearing larger in perspective. */
export function mobileFraming(yaw: number) {
  const side = Math.cos(2 * yaw);
  return {
    span: 5.33 + 0.22 * side,
    offset: 0.23 * Math.sin(2 * yaw) * (1 - 0.55 * side),
  };
}

/** Filter pointer velocity in time, independent of the touch sampling rate. */
export function dragSpeed(previous: number, degrees: number, ms: number) {
  const speed = Math.max(-0.35, Math.min(0.35, degrees / ms));
  return speed + (previous - speed) * Math.exp(-ms / 32);
}

/** Integrate a decaying velocity over the whole frame, in degrees and ms. */
export function coast(speed: number, ms: number) {
  const next = speed * Math.exp(-ms / 275);
  return { degrees: (speed - next) * 275, speed: next };
}

/** One step of a pull towards a goal that never overshoots. Exact for any frame time, and it keeps
 * its speed when the goal moves, so quick presses and wheel notches run together into one motion.
 * `offset` is the way still to go; `speed` is per second. */
export function glide(offset: number, speed: number, ms: number, pull: number) {
  const t = ms / 1000, c = speed + pull * offset, fade = Math.exp(-pull * t);
  return { offset: (offset + c * t) * fade, speed: (speed - pull * c * t) * fade };
}
