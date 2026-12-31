export const START_YAW = 45;

/** The turntable's own angle, turned into degrees walked around the car: 0 is head-on, 90 its left side. */
export const bearingFromYaw = (yaw: number): number => Math.round((((90 - yaw) % 360) + 360) % 360) % 360;

export const SIDES = ['front', 'frontLeft', 'left', 'rearLeft', 'rear', 'rearRight', 'right', 'frontRight'] as const;
export type Side = (typeof SIDES)[number];
export const sideOf = (bearing: number): Side => SIDES[Math.round(bearing / 45) % 8]!;
