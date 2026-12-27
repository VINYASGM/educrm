/**
 * liquidOptics.ts
 * Real optical physics & math utilities for EduCRM's Liquid Glassmorphism theme.
 *
 * Implements:
 * - Snell's law of refraction (n1 * sin(theta_i) = n2 * sin(theta_t))
 * - Lateral slab ray displacement
 * - Schlick's Fresnel reflectance approximation
 * - Cauchy's chromatic dispersion equation (BK7 crown glass)
 * - Superellipse (squircle) meniscus bezel signed-distance heightfield & normals
 * - Blinn-Phong + Fresnel grazing specular irradiance
 * - Procedural SVG <feDisplacementMap> refraction field generator
 */

export const IOR = {
  AIR: 1.0,
  WATER: 1.333,
  FUSED_SILICA: 1.458,
  ACRYLIC: 1.49,
  BOROSILICATE_GLASS: 1.52,
} as const;

/** BK7 crown glass Cauchy coefficients: n(lambda) = A + B / lambda^2 (lambda in micrometers) */
export const CAUCHY_BK7 = {
  A: 1.5046,
  B: 0.0042,
} as const;

export const SPECTRAL_WAVELENGTHS_UM = {
  red: 0.65,
  green: 0.532,
  blue: 0.45,
} as const;

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface RefractionMapConfig {
  /** Logical texture width/height in pixels (kept small for fast startup & 0 jank) */
  width: number;
  height: number;
  /** Superellipse exponent (2 = ellipse, 4 = Apple-like squircle) */
  superellipsePower?: number;
  /** Relative bezel width as fraction of min(halfWidth, halfHeight), 0..1 */
  bezelRatio?: number;
  /** Physical slab thickness in arbitrary units controlling refraction slope */
  thickness?: number;
  /** Glass refractive index (default borosilicate 1.52) */
  ior?: number;
  /** Maximum pixel offset encoding scale for R/G displacement channels */
  maxDisplacementPx?: number;
}

export interface DisplacementField {
  width: number;
  height: number;
  /** Normalized RGBA pixel buffer ready for ImageData / canvas encoding */
  data: Uint8ClampedArray;
  /** Recommended SVG feDisplacementMap `scale` attribute matching maxDisplacementPx */
  recommendedScale: number;
  /** Peak absolute lateral displacement encountered (px) */
  peakDisplacement: number;
}

export interface ChromaticDispersionOffsets {
  redIor: number;
  greenIor: number;
  blueIor: number;
  /** Relative displacement multipliers normalized against green */
  redScale: number;
  greenScale: number;
  blueScale: number;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function normalize3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-8) return { x: 0, y: 0, z: 1 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Snell's Law: n1 * sin(thetaI) = n2 * sin(thetaT)
 * Returns refracted angle in radians, or null on total internal reflection (TIR).
 */
export function snellRefractAngle(thetaI: number, n1: number, n2: number): number | null {
  const sinT = (n1 / n2) * Math.sin(thetaI);
  if (Math.abs(sinT) > 1) return null;
  return Math.asin(sinT);
}

/**
 * Lateral shift of a ray traversing a dielectric glass slab of thickness `t`.
 * dx = t * sin(thetaI - thetaT) / cos(thetaT)
 */
export function slabLateralDisplacement(
  thetaI: number,
  thickness: number,
  n1: number = IOR.AIR,
  n2: number = IOR.BOROSILICATE_GLASS
): number {
  const thetaT = snellRefractAngle(thetaI, n1, n2);
  if (thetaT === null) return 0;
  const cosT = Math.cos(thetaT);
  if (Math.abs(cosT) < 1e-6) return 0;
  return thickness * (Math.sin(thetaI - thetaT) / cosT);
}

/**
 * Schlick's Fresnel reflectance approximation.
 * cosTheta is dot(N, V) clamped to [0, 1].
 */
export function schlickFresnel(
  cosTheta: number,
  n1: number = IOR.AIR,
  n2: number = IOR.BOROSILICATE_GLASS
): number {
  const r0 = Math.pow((n1 - n2) / (n1 + n2), 2);
  const c = clamp(cosTheta, 0, 1);
  return r0 + (1 - r0) * Math.pow(1 - c, 5);
}

/**
 * Cauchy's empirical dispersion equation: n(lambda) = A + B / lambda^2
 * lambdaUm is wavelength in micrometers (e.g. 0.65 for red, 0.45 for blue).
 */
export function cauchyRefractiveIndex(
  lambdaUm: number,
  a: number = CAUCHY_BK7.A,
  b: number = CAUCHY_BK7.B
): number {
  const safeLambda = Math.max(lambdaUm, 0.1);
  return a + b / (safeLambda * safeLambda);
}

/**
 * Computes R/G/B refractive indices and normalized displacement scales for
 * physically plausible subtle chromatic aberration along curved glass rims.
 */
export function computeChromaticDispersion(
  incidentAngleRad: number = Math.PI / 4,
  thickness: number = 14
): ChromaticDispersionOffsets {
  const redIor = cauchyRefractiveIndex(SPECTRAL_WAVELENGTHS_UM.red);
  const greenIor = cauchyRefractiveIndex(SPECTRAL_WAVELENGTHS_UM.green);
  const blueIor = cauchyRefractiveIndex(SPECTRAL_WAVELENGTHS_UM.blue);

  const dR = slabLateralDisplacement(incidentAngleRad, thickness, IOR.AIR, redIor);
  const dG = slabLateralDisplacement(incidentAngleRad, thickness, IOR.AIR, greenIor);
  const dB = slabLateralDisplacement(incidentAngleRad, thickness, IOR.AIR, blueIor);
  const base = Math.abs(dG) > 1e-6 ? dG : 1;

  return {
    redIor,
    greenIor,
    blueIor,
    redScale: dR / base,
    greenScale: 1,
    blueScale: dB / base,
  };
}

/**
 * Smooth superellipse (squircle) signed distance proxy inside [-1, 1]^2.
 * Returns normalized distance from the outer boundary (0 on edge, >0 inside).
 */
export function superellipseDepth(
  nx: number,
  ny: number,
  power: number = 4
): number {
  const p = Math.max(2, power);
  const norm = Math.pow(
    Math.pow(Math.abs(nx), p) + Math.pow(Math.abs(ny), p),
    1 / p
  );
  return clamp(1 - norm, 0, 1);
}

/**
 * Circular meniscus bevel height profile across the bezel band [0, bezelRatio].
 * h(u) = sqrt(1 - (1 - u)^2), flat plateau h = 1 in the lens interior.
 */
export function meniscusHeight(depth: number, bezelRatio: number): number {
  if (depth <= 0) return 0;
  if (depth >= bezelRatio || bezelRatio <= 0) return 1;
  const u = clamp(depth / bezelRatio, 0, 1);
  return Math.sqrt(Math.max(0, 1 - (1 - u) * (1 - u)));
}

/**
 * Computes Blinn-Phong specular irradiance weighted by Schlick Fresnel reflectance.
 */
export function fresnelSpecularIrradiance(
  normal: Vec3,
  lightDir: Vec3,
  viewDir: Vec3 = { x: 0, y: 0, z: 1 },
  shininess: number = 48,
  ior: number = IOR.BOROSILICATE_GLASS
): number {
  const n = normalize3(normal);
  const l = normalize3(lightDir);
  const v = normalize3(viewDir);
  const half = normalize3({ x: l.x + v.x, y: l.y + v.y, z: l.z + v.z });
  const nDotH = clamp(n.x * half.x + n.y * half.y + n.z * half.z, 0, 1);
  const nDotV = clamp(n.x * v.x + n.y * v.y + n.z * v.z, 0, 1);
  const fresnel = schlickFresnel(nDotV, IOR.AIR, ior);
  return Math.pow(nDotH, shininess) * (0.35 + 1.8 * fresnel);
}

/**
 * Generates an RGBA displacement field for SVG `<feDisplacementMap>`.
 * - R channel: horizontal Snell lateral displacement (128 = 0 shift)
 * - G channel: vertical Snell lateral displacement (128 = 0 shift)
 * - B channel: Fresnel grazing reflectance weight (0..255)
 * - A channel: 255 (opaque sample)
 */
export function generateDisplacementField(config: RefractionMapConfig): DisplacementField {
  const width = Math.max(8, Math.round(config.width));
  const height = Math.max(8, Math.round(config.height));
  const power = config.superellipsePower ?? 4;
  const bezelRatio = clamp(config.bezelRatio ?? 0.28, 0.05, 0.9);
  const thickness = config.thickness ?? 16;
  const ior = config.ior ?? IOR.BOROSILICATE_GLASS;
  const maxDisp = config.maxDisplacementPx ?? 18;

  const data = new Uint8ClampedArray(width * height * 4);
  const eps = 1.5 / Math.min(width, height);
  let peakDisplacement = 0;

  for (let y = 0; y < height; y++) {
    const ny = ((y + 0.5) / height) * 2 - 1;
    for (let x = 0; x < width; x++) {
      const nx = ((x + 0.5) / width) * 2 - 1;
      const idx = (y * width + x) * 4;

      const depth = superellipseDepth(nx, ny, power);
      if (depth <= 0 || depth >= bezelRatio) {
        data[idx] = 128;
        data[idx + 1] = 128;
        data[idx + 2] = depth <= 0 ? 220 : 12;
        data[idx + 3] = 255;
        continue;
      }

      // Central-difference height gradient along the meniscus bevel
      const hL = meniscusHeight(superellipseDepth(nx - eps, ny, power), bezelRatio);
      const hR = meniscusHeight(superellipseDepth(nx + eps, ny, power), bezelRatio);
      const hU = meniscusHeight(superellipseDepth(nx, ny - eps, power), bezelRatio);
      const hD = meniscusHeight(superellipseDepth(nx, ny + eps, power), bezelRatio);

      const gx = (hR - hL) / (2 * eps);
      const gy = (hD - hU) / (2 * eps);
      const gradMag = Math.hypot(gx, gy);

      const normal = normalize3({ x: -gx * 0.22, y: -gy * 0.22, z: 1 });
      const cosTheta = clamp(normal.z, 0, 1);
      const thetaI = Math.acos(cosTheta);
      const shift = slabLateralDisplacement(thetaI, thickness, IOR.AIR, ior);
      const fresnel = schlickFresnel(cosTheta, IOR.AIR, ior);

      const dirX = gradMag > 1e-6 ? -gx / gradMag : 0;
      const dirY = gradMag > 1e-6 ? -gy / gradMag : 0;
      const dx = dirX * shift;
      const dy = dirY * shift;

      const mag = Math.hypot(dx, dy);
      if (mag > peakDisplacement) peakDisplacement = mag;

      data[idx] = clamp(Math.round(128 + (dx / maxDisp) * 127), 0, 255);
      data[idx + 1] = clamp(Math.round(128 + (dy / maxDisp) * 127), 0, 255);
      data[idx + 2] = clamp(Math.round(fresnel * 255), 0, 255);
      data[idx + 3] = 255;
    }
  }

  return {
    width,
    height,
    data,
    recommendedScale: maxDisp * 2,
    peakDisplacement,
  };
}

/**
 * Encodes a generated displacement field as a PNG data URL in the browser.
 * Returns null in SSR / non-canvas environments (e.g., Node Vitest without canvas).
 */
export function displacementFieldToDataUrl(field: DisplacementField): string | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = field.width;
  canvas.height = field.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const imgData = new ImageData(new Uint8ClampedArray(field.data), field.width, field.height);
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

/**
 * Maps pointer coordinates inside an element bounding box into a subtle specular
 * light angle and normalized (-1..1) tilt vector.
 */
export function computePointerOptics(
  normX: number,
  normY: number,
  maxTiltDeg: number = 4.5
): {
  lightXPercent: number;
  lightYPercent: number;
  rotateXDeg: number;
  rotateYDeg: number;
  fresnelBoost: number;
} {
  const cx = clamp(normX, 0, 1);
  const cy = clamp(normY, 0, 1);
  const centeredX = (cx - 0.5) * 2;
  const centeredY = (cy - 0.5) * 2;
  const radial = clamp(Math.hypot(centeredX, centeredY), 0, 1.414);
  const cosTheta = clamp(Math.cos((radial / 1.414) * (Math.PI * 0.42)), 0, 1);

  return {
    lightXPercent: Number((cx * 100).toFixed(2)),
    lightYPercent: Number((cy * 100).toFixed(2)),
    rotateXDeg: Number((-centeredY * maxTiltDeg).toFixed(3)),
    rotateYDeg: Number((centeredX * maxTiltDeg).toFixed(3)),
    fresnelBoost: Number(schlickFresnel(cosTheta, IOR.AIR, IOR.BOROSILICATE_GLASS).toFixed(4)),
  };
}
