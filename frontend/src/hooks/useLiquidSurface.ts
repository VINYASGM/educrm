import { useEffect, useRef } from 'react';
import { computePointerOptics } from '@/lib/liquidOptics';
import { SPRING_PRESETS, stepSpring, type SpringState } from '@/lib/springPhysics';

interface LiquidSurfaceOptions {
  /** Maximum subtle 3D optical tilt angle in degrees (default 2.2) */
  maxTiltDeg?: number;
  /** Disable 3D tilt while preserving specular pointer sheen */
  specularOnly?: boolean;
}

/**
 * useLiquidSurface
 * Attaches real Fresnel pointer-tracked specular light + analytical damped-spring
 * micro-tilt directly onto an interactive glass surface DOM node.
 *
 * Performance & Accessibility invariants:
 * - Zero React re-renders per frame (mutates element CSS vars/transform directly).
 * - Gated to `(hover: hover) and (pointer: fine)` and disabled under
 *   `prefers-reduced-motion: reduce`.
 * - Stops the rAF loop completely once all springs settle within epsilon.
 */
export function useLiquidSurface<T extends HTMLElement = HTMLElement>(
  options: LiquidSurfaceOptions = {}
) {
  const { maxTiltDeg = 2.2, specularOnly = false } = options;
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return;

    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!finePointer || reducedMotion) return;

    let rafId: number | null = null;
    let lastTime = 0;

    const target = { rx: 0, ry: 0, lx: 50, ly: 0, opacity: 0 };
    const state: Record<'rx' | 'ry' | 'lx' | 'ly' | 'opacity', SpringState> = {
      rx: { value: 0, velocity: 0 },
      ry: { value: 0, velocity: 0 },
      lx: { value: 50, velocity: 0 },
      ly: { value: 0, velocity: 0 },
      opacity: { value: 0, velocity: 0 },
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const cfg = SPRING_PRESETS.magnetic;
      state.rx = stepSpring(state.rx, target.rx, cfg, dt);
      state.ry = stepSpring(state.ry, target.ry, cfg, dt);
      state.lx = stepSpring(state.lx, target.lx, SPRING_PRESETS.liquid, dt);
      state.ly = stepSpring(state.ly, target.ly, SPRING_PRESETS.liquid, dt);
      state.opacity = stepSpring(state.opacity, target.opacity, SPRING_PRESETS.liquid, dt);

      el.style.setProperty('--specular-x', `${state.lx.value.toFixed(2)}%`);
      el.style.setProperty('--specular-y', `${state.ly.value.toFixed(2)}%`);
      el.style.setProperty('--specular-o', state.opacity.value.toFixed(3));

      if (!specularOnly) {
        el.style.transform = `perspective(900px) rotateX(${state.rx.value.toFixed(3)}deg) rotateY(${state.ry.value.toFixed(3)}deg)`;
      }

      const settled =
        Math.abs(state.rx.value - target.rx) < 0.01 &&
        Math.abs(state.ry.value - target.ry) < 0.01 &&
        Math.abs(state.lx.value - target.lx) < 0.15 &&
        Math.abs(state.ly.value - target.ly) < 0.15 &&
        Math.abs(state.opacity.value - target.opacity) < 0.01 &&
        Math.abs(state.opacity.velocity) < 0.02;

      if (settled) {
        rafId = null;
        if (target.opacity === 0 && !specularOnly) {
          el.style.transform = '';
        }
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const ensureLoop = () => {
      if (rafId !== null) return;
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(tick);
    };

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const nx = (e.clientX - rect.left) / rect.width;
      const ny = (e.clientY - rect.top) / rect.height;
      const optics = computePointerOptics(nx, ny, specularOnly ? 0 : maxTiltDeg);

      target.lx = optics.lightXPercent;
      target.ly = optics.lightYPercent;
      target.rx = optics.rotateXDeg;
      target.ry = optics.rotateYDeg;
      target.opacity = 1;
      ensureLoop();
    };

    const onLeave = () => {
      target.rx = 0;
      target.ry = 0;
      target.opacity = 0;
      ensureLoop();
    };

    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave, { passive: true });

    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, [maxTiltDeg, specularOnly]);

  return ref;
}
