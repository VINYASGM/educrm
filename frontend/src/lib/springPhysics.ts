/**
 * springPhysics.ts
 * Analytical second-order damped harmonic oscillator physics for EduCRM.
 *
 * Solves: m * x'' + c * x' + k * (x - x_target) = 0
 * Supports all three physical regimes analytically (zero Euler drift):
 * - Underdamped (zeta < 1)
 * - Critically damped (zeta = 1)
 * - Overdamped (zeta > 1)
 *
 * Also synthesizes GPU-composited CSS `linear(...)` easing curves directly
 * from the exact harmonic step response (0 JS/frame runtime cost!).
 */

export interface SpringConfig {
  /** Spring stiffness coefficient k (N/m equivalent) */
  stiffness: number;
  /** Viscous damping coefficient c (N*s/m equivalent) */
  damping: number;
  /** Effective mass m (kg equivalent) */
  mass: number;
}

export interface SpringState {
  value: number;
  velocity: number;
}

export interface SpringMetrics {
  omega0: number;
  zeta: number;
  regime: 'underdamped' | 'critical' | 'overdamped';
}

/**
 * EduCRM domain-calibrated spring presets gated by interaction frequency:
 * - tactile: crisp button/chip press response (~210 ms visual settle)
 * - liquid: fluid surface slide / tab meniscus (~280 ms settle)
 * - sheet: modal, command palette, disposition drawer (~260 ms, near-critical)
 * - magnetic: viscous pointer specular glint & subtle glass tilt
 */
export const SPRING_PRESETS = {
  tactile: { stiffness: 460, damping: 28, mass: 1 },
  liquid: { stiffness: 280, damping: 24, mass: 1 },
  sheet: { stiffness: 360, damping: 35, mass: 1 },
  magnetic: { stiffness: 180, damping: 22, mass: 1 },
} as const satisfies Record<string, SpringConfig>;

export type SpringPresetName = keyof typeof SPRING_PRESETS;

export function analyzeSpring(config: SpringConfig): SpringMetrics {
  const m = Math.max(config.mass, 1e-4);
  const k = Math.max(config.stiffness, 1e-4);
  const c = Math.max(config.damping, 0);
  const omega0 = Math.sqrt(k / m);
  const zeta = c / (2 * Math.sqrt(k * m));

  const regime: SpringMetrics['regime'] =
    Math.abs(zeta - 1) < 1e-4 ? 'critical' : zeta < 1 ? 'underdamped' : 'overdamped';

  return { omega0, zeta, regime };
}

/**
 * Closed-form analytical step of the damped harmonic oscillator over `dtSec`.
 * Preserves exact position and velocity continuity across rapid interruptions!
 */
export function stepSpring(
  state: SpringState,
  target: number,
  config: SpringConfig,
  dtSec: number
): SpringState {
  if (dtSec <= 0) return { ...state };
  const { omega0, zeta, regime } = analyzeSpring(config);
  const x0 = state.value - target;
  const v0 = state.velocity;

  if (regime === 'underdamped') {
    const omegaD = omega0 * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * omega0 * dtSec);
    const cos = Math.cos(omegaD * dtSec);
    const sin = Math.sin(omegaD * dtSec);
    const b = (v0 + zeta * omega0 * x0) / omegaD;

    const x = decay * (x0 * cos + b * sin);
    const v =
      decay *
      ((b * omegaD - zeta * omega0 * x0) * cos -
        (x0 * omegaD + zeta * omega0 * b) * sin);

    return { value: target + x, velocity: v };
  }

  if (regime === 'critical') {
    const decay = Math.exp(-omega0 * dtSec);
    const b = v0 + omega0 * x0;
    const x = decay * (x0 + b * dtSec);
    const v = decay * (b - omega0 * (x0 + b * dtSec));
    return { value: target + x, velocity: v };
  }

  // Overdamped (zeta > 1)
  const sqrtTerm = Math.sqrt(zeta * zeta - 1);
  const r1 = -omega0 * (zeta - sqrtTerm);
  const r2 = -omega0 * (zeta + sqrtTerm);
  const c2 = (v0 - r1 * x0) / (r2 - r1);
  const c1 = x0 - c2;
  const e1 = Math.exp(r1 * dtSec);
  const e2 = Math.exp(r2 * dtSec);

  const x = c1 * e1 + c2 * e2;
  const v = c1 * r1 * e1 + c2 * r2 * e2;
  return { value: target + x, velocity: v };
}

/**
 * Computes normalized step response position f(t) from 0 -> 1.
 */
export function evaluateSpringStep(tSec: number, config: SpringConfig): number {
  return stepSpring({ value: 0, velocity: 0 }, 1, config, tSec).value;
}

/**
 * Estimates physical settle duration (ms) when both displacement and velocity
 * stay inside `epsilon` of equilibrium.
 */
export function estimateSettleTimeMs(
  config: SpringConfig,
  epsilon: number = 0.004,
  maxDurationMs: number = 900
): number {
  const stepSec = 0.004;
  const steps = Math.ceil(maxDurationMs / 1000 / stepSec);
  let lastUnsettledMs = 0;

  for (let i = 0; i <= steps; i++) {
    const tSec = i * stepSec;
    const s = stepSpring({ value: 0, velocity: 0 }, 1, config, tSec);
    if (Math.abs(1 - s.value) > epsilon || Math.abs(s.velocity) > epsilon * 8) {
      lastUnsettledMs = Math.round(tSec * 1000);
    }
  }
  return Math.max(80, Math.min(maxDurationMs, lastUnsettledMs));
}

/**
 * Converts a damped harmonic spring into a CSS `linear(...)` timing function string
 * for zero-JS GPU-composited transitions.
 */
export function sampleSpringLinearEasing(
  config: SpringConfig,
  samples: number = 28,
  durationMs?: number
): { easing: string; durationMs: number } {
  const totalMs = durationMs ?? estimateSettleTimeMs(config);
  const count = Math.max(8, Math.min(48, Math.round(samples)));
  const points: string[] = [];

  for (let i = 0; i <= count; i++) {
    const progress = i / count;
    const tSec = (progress * totalMs) / 1000;
    const val = i === count ? 1 : i === 0 ? 0 : evaluateSpringStep(tSec, config);
    points.push(val.toFixed(4).replace(/\.?0+$/, ''));
  }

  return {
    easing: `linear(${points.join(', ')})`,
    durationMs: totalMs,
  };
}

/**
 * Incompressible fluid droplet squash-and-stretch factor (conserves 2D area: sx * sy = 1).
 * `compression` in [0, 0.15] represents gentle downward press energy.
 */
export function conservedDropletScale(compression: number): { scaleX: number; scaleY: number } {
  const c = Math.max(0, Math.min(0.15, compression));
  const scaleY = 1 - c;
  const scaleX = 1 / scaleY;
  return {
    scaleX: Number(scaleX.toFixed(4)),
    scaleY: Number(scaleY.toFixed(4)),
  };
}
