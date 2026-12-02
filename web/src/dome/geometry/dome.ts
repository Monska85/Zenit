// SPDX-License-Identifier: GPL-3.0-or-later

// The dimensions of the dome and where a direction meets its outer surface (docs/web/dome-generator-v1.md#geometry).
// Millimeters, origin at the LED, x east, y north, z up.

/** Outer sphere radius. */
export const R = 90.0;
/** Elevation where the sphere turns into the cone, degrees. */
export const E_CONE = 45.0;
/** Rounding of the tip (outer). */
export const R_TIP = 20.0;
/** Wall above the band. */
export const WALL = 1.5;
/** Wall of the band, 0 to 20 degrees. */
export const WALL_BAND = 2.0;
/** Top of the band, degrees. */
export const E_BAND = 20.0;
/** How far the rim goes below the LED plane. */
export const RIM = 4.0;
/** The flat inner ceiling inside the tip. */
export const Z_CEILING = 114.0;
/** A hole's cylinder starts this far inside the outer surface and ends this far outside. */
export const HOLE_IN = 4.0;
export const HOLE_OUT = 2.0;
/** The 45-degree chamfer of the rim's two bottom edges. */
export const CHAMFER = 0.5;
/** No hole above this elevation (the solid ceiling of the tip), degrees. */
export const MAX_ELEVATION = 82.0;

const DEG = Math.PI / 180;
const C45 = Math.cos(45 * DEG);

const R0 = R * Math.cos(E_CONE * DEG);
const Z0 = R * Math.sin(E_CONE * DEG);
/** The theoretical apex of the outer cone, never built. */
export const Z_APEX = Z0 + R0 * Math.tan((90 - E_CONE) * DEG);
/** Center of the tip rounding on the axis. */
export const Z_TIP_CENTER = Z_APEX - R_TIP / Math.sin(E_CONE * DEG);
/** The real top of the dome. */
export const Z_TOP = Z_TIP_CENTER + R_TIP;
/** Elevation where the cone meets the tip rounding, degrees. */
export const E_FILLET = Math.atan2(Z_TIP_CENTER + R_TIP * Math.cos(E_CONE * DEG), R_TIP * Math.sin(E_CONE * DEG)) / DEG;
/** The inner cone is the line r + z = K_INNER. */
export const K_INNER = (R - WALL) * Math.SQRT2;
export { C45 };

/** Distance from the LED to the outer surface along the ray at elevation `alt` degrees. */
export function surfaceDistance(alt: number): number {
  const e = alt * DEG;
  if (alt <= E_CONE) return R;
  if (alt < E_FILLET) return (R0 * Z_APEX) / (Math.cos(e) * (Z_APEX - Z0) + R0 * Math.sin(e));
  const zc = Z_TIP_CENTER;
  return zc * Math.sin(e) + Math.sqrt(R_TIP ** 2 - (zc * Math.cos(e)) ** 2);
}

export type Zone = "sphere" | "cone";

export const zoneOf = (alt: number): Zone => (alt <= E_CONE ? "sphere" : "cone");

/** The hole center on the outer surface for a direction (elevation, azimuth from north through east, degrees). */
export function holeCenter(alt: number, az: number): [number, number, number] {
  const d = surfaceDistance(alt);
  const e = alt * DEG;
  const t = az * DEG;
  return [d * Math.cos(e) * Math.sin(t), d * Math.cos(e) * Math.cos(t), d * Math.sin(e)];
}
