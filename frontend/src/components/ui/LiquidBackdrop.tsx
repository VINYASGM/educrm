import { useEffect, useMemo, useState } from 'react';
import {
  IOR,
  displacementFieldToDataUrl,
  generateDisplacementField,
} from '@/lib/liquidOptics';
import { SPRING_PRESETS, sampleSpringLinearEasing } from '@/lib/springPhysics';

interface FilterMaps {
  lensUrl: string;
  pillUrl: string;
  lensScale: number;
  pillScale: number;
}

/**
 * LiquidBackdrop
 * - Renders a quiet, monochromatic atmospheric slate-mist architectural stage
 *   (ZERO colorful gradient blobs) so every floating rounded glass sheet sits
 *   over calm optical depth with high-contrast legibility.
 * - Generates runtime achromatic SVG <feDisplacementMap> refraction lenses
 *   derived from Snell's law and a superellipse meniscus SDF bevel (no rainbow
 *   color fringes).
 * - Publishes exact damped-harmonic spring `linear(...)` timing curves to `:root`.
 */
export function LiquidBackdrop() {
  const [maps, setMaps] = useState<FilterMaps | null>(null);

  const springTokens = useMemo(() => {
    const tactile = sampleSpringLinearEasing(SPRING_PRESETS.tactile, 24);
    const liquid = sampleSpringLinearEasing(SPRING_PRESETS.liquid, 28);
    const sheet = sampleSpringLinearEasing(SPRING_PRESETS.sheet, 28);
    return { tactile, liquid, sheet };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--ease-spring-tactile', springTokens.tactile.easing);
    root.style.setProperty('--dur-spring-tactile', `${springTokens.tactile.durationMs}ms`);
    root.style.setProperty('--ease-spring-liquid', springTokens.liquid.easing);
    root.style.setProperty('--dur-spring-liquid', `${springTokens.liquid.durationMs}ms`);
    root.style.setProperty('--ease-spring-sheet', springTokens.sheet.easing);
    root.style.setProperty('--dur-spring-sheet', `${springTokens.sheet.durationMs}ms`);
  }, [springTokens]);

  useEffect(() => {
    const lensField = generateDisplacementField({
      width: 96,
      height: 96,
      superellipsePower: 4.5,
      bezelRatio: 0.24,
      thickness: 12,
      ior: IOR.BOROSILICATE_GLASS,
      maxDisplacementPx: 14,
    });
    const pillField = generateDisplacementField({
      width: 96,
      height: 48,
      superellipsePower: 4,
      bezelRatio: 0.42,
      thickness: 9,
      ior: IOR.ACRYLIC,
      maxDisplacementPx: 10,
    });
    const lensUrl = displacementFieldToDataUrl(lensField);
    const pillUrl = displacementFieldToDataUrl(pillField);
    if (!lensUrl || !pillUrl) return;

    setMaps({
      lensUrl,
      pillUrl,
      lensScale: 15,
      pillScale: 10,
    });
  }, []);

  return (
    <>
      <div className="liquid-stage" aria-hidden="true">
        <div className="liquid-horizon" />
        <div className="liquid-disc liquid-disc-a" />
        <div className="liquid-disc liquid-disc-b" />
        <div className="liquid-disc liquid-disc-c" />
        <div className="liquid-optical-grain" />
      </div>

      {maps && (
        <svg
          className="liquid-svg-defs"
          width="0"
          height="0"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            {/* Achromatic Snell's law meniscus refraction lens (zero color fringes) */}
            <filter
              id="liquid-refract-lens"
              x="-10%"
              y="-10%"
              width="120%"
              height="120%"
              colorInterpolationFilters="sRGB"
            >
              <feImage
                href={maps.lensUrl}
                x="0%"
                y="0%"
                width="100%"
                height="100%"
                preserveAspectRatio="none"
                result="dispMap"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="dispMap"
                scale={maps.lensScale}
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>

            {/* Compact meniscus refraction for floating pill strips */}
            <filter
              id="liquid-refract-pill"
              x="-10%"
              y="-10%"
              width="120%"
              height="120%"
              colorInterpolationFilters="sRGB"
            >
              <feImage
                href={maps.pillUrl}
                x="0%"
                y="0%"
                width="100%"
                height="100%"
                preserveAspectRatio="none"
                result="pillMap"
              />
              <feDisplacementMap
                in="SourceGraphic"
                in2="pillMap"
                scale={maps.pillScale}
                xChannelSelector="R"
                yChannelSelector="G"
              />
            </filter>
          </defs>
        </svg>
      )}
    </>
  );
}
