import { describe, expect, it } from 'vitest';
import {
  SPRING_PRESETS,
  analyzeSpring,
  conservedDropletScale,
  estimateSettleTimeMs,
  evaluateSpringStep,
  sampleSpringLinearEasing,
  stepSpring,
} from '../src/lib/springPhysics';

describe('springPhysics', () => {
  it('classifies underdamped, critically damped, and overdamped regimes accurately', () => {
    expect(analyzeSpring({ stiffness: 400, damping: 20, mass: 1 }).regime).toBe('underdamped');
    expect(analyzeSpring({ stiffness: 400, damping: 40, mass: 1 }).regime).toBe('critical');
    expect(analyzeSpring({ stiffness: 400, damping: 60, mass: 1 }).regime).toBe('overdamped');
  });

  it('converges smoothly to target equilibrium across all three damping regimes', () => {
    const regimes = [
      { stiffness: 360, damping: 22, mass: 1 }, // underdamped
      { stiffness: 360, damping: 2 * Math.sqrt(360), mass: 1 }, // critical
      { stiffness: 360, damping: 55, mass: 1 }, // overdamped
    ];

    for (const cfg of regimes) {
      const settled = stepSpring({ value: 0, velocity: 0 }, 1, cfg, 2.0);
      expect(settled.value).toBeCloseTo(1, 3);
      expect(Math.abs(settled.velocity)).toBeLessThan(0.05);
    }
  });

  it('exhibits physical overshoot when underdamped and monotonic approach when critically damped', () => {
    let maxUnder = 0;
    let maxCrit = 0;
    for (let t = 0; t <= 0.6; t += 0.01) {
      maxUnder = Math.max(maxUnder, evaluateSpringStep(t, SPRING_PRESETS.tactile));
      maxCrit = Math.max(maxCrit, evaluateSpringStep(t, { stiffness: 360, damping: 2 * Math.sqrt(360), mass: 1 }));
    }
    expect(maxUnder).toBeGreaterThan(1.01);
    expect(maxCrit).toBeLessThanOrEqual(1.001);
  });

  it('preserves velocity continuity on mid-flight interruption', () => {
    const mid = stepSpring({ value: 0, velocity: 0 }, 1, SPRING_PRESETS.liquid, 0.08);
    expect(mid.velocity).toBeGreaterThan(0);
    const redirected = stepSpring(mid, 0, SPRING_PRESETS.liquid, 0.005);
    expect(redirected.velocity).toBeLessThan(mid.velocity);
    expect(Math.abs(redirected.value - mid.value)).toBeLessThan(0.15);
  });

  it('generates valid CSS linear() easing curves and realistic settle durations', () => {
    const settle = estimateSettleTimeMs(SPRING_PRESETS.sheet);
    expect(settle).toBeGreaterThanOrEqual(120);
    expect(settle).toBeLessThanOrEqual(600);

    const sampled = sampleSpringLinearEasing(SPRING_PRESETS.tactile, 16);
    expect(sampled.easing.startsWith('linear(0,')).toBe(true);
    expect(sampled.easing.endsWith(', 1)')).toBe(true);
    expect(sampled.durationMs).toBeGreaterThan(0);
  });

  it('conserves 2D area during incompressible liquid droplet compression', () => {
    const rest = conservedDropletScale(0);
    expect(rest.scaleX * rest.scaleY).toBeCloseTo(1, 5);
    const pressed = conservedDropletScale(0.06);
    expect(pressed.scaleY).toBeLessThan(1);
    expect(pressed.scaleX).toBeGreaterThan(1);
    expect(pressed.scaleX * pressed.scaleY).toBeCloseTo(1, 3);
  });
});
