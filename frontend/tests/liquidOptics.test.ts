import { describe, expect, it } from 'vitest';
import {
  IOR,
  cauchyRefractiveIndex,
  computeChromaticDispersion,
  computePointerOptics,
  fresnelSpecularIrradiance,
  generateDisplacementField,
  meniscusHeight,
  schlickFresnel,
  slabLateralDisplacement,
  snellRefractAngle,
  superellipseDepth,
} from '../src/lib/liquidOptics';

describe('liquidOptics', () => {
  it('obeys Snell law n1 * sin(thetaI) = n2 * sin(thetaT)', () => {
    const thetaI = Math.PI / 6; // 30 deg
    const thetaT = snellRefractAngle(thetaI, IOR.AIR, IOR.BOROSILICATE_GLASS);
    expect(thetaT).not.toBeNull();
    expect(IOR.AIR * Math.sin(thetaI)).toBeCloseTo(
      IOR.BOROSILICATE_GLASS * Math.sin(thetaT!),
      10
    );
  });

  it('detects total internal reflection when glass-to-air angle exceeds critical angle', () => {
    const grazing = (70 * Math.PI) / 180; // > critical angle (~41.1 deg for n=1.52)
    expect(snellRefractAngle(grazing, IOR.BOROSILICATE_GLASS, IOR.AIR)).toBeNull();
  });

  it('computes positive lateral slab displacement for oblique rays and zero at normal incidence', () => {
    expect(slabLateralDisplacement(0, 14)).toBeCloseTo(0, 10);
    expect(slabLateralDisplacement(Math.PI / 4, 14)).toBeGreaterThan(0);
  });

  it('computes Schlick Fresnel reflectance accurately at normal and grazing angles', () => {
    const f0 = schlickFresnel(1, IOR.AIR, IOR.BOROSILICATE_GLASS);
    expect(f0).toBeCloseTo(Math.pow((1 - 1.52) / (1 + 1.52), 2), 6); // ~0.0426
    expect(schlickFresnel(0, IOR.AIR, IOR.BOROSILICATE_GLASS)).toBeCloseTo(1, 6);
    expect(schlickFresnel(0.25, IOR.AIR, IOR.BOROSILICATE_GLASS)).toBeGreaterThan(f0);
  });

  it('models BK7 chromatic dispersion with blue refracting stronger than red', () => {
    expect(cauchyRefractiveIndex(0.45)).toBeGreaterThan(cauchyRefractiveIndex(0.65));
    const disp = computeChromaticDispersion(Math.PI / 4, 14);
    expect(disp.blueIor).toBeGreaterThan(disp.greenIor);
    expect(disp.greenIor).toBeGreaterThan(disp.redIor);
    expect(disp.blueScale).toBeGreaterThan(disp.redScale);
  });

  it('models smooth superellipse depth and circular meniscus height plateau', () => {
    expect(superellipseDepth(0, 0, 4)).toBeCloseTo(1, 6);
    expect(superellipseDepth(1, 0, 4)).toBeCloseTo(0, 6);
    expect(meniscusHeight(0, 0.3)).toBe(0);
    expect(meniscusHeight(0.3, 0.3)).toBeCloseTo(1, 6);
    expect(meniscusHeight(0.7, 0.3)).toBe(1);
  });

  it('generates valid RGBA displacement field with neutral center and refracting bezel', () => {
    const field = generateDisplacementField({
      width: 48,
      height: 48,
      superellipsePower: 4,
      bezelRatio: 0.3,
      thickness: 16,
    });
    expect(field.data.length).toBe(48 * 48 * 4);
    expect(field.peakDisplacement).toBeGreaterThan(0);

    // Center pixel sits on flat plateau -> zero displacement (128, 128)
    const centerIdx = (24 * 48 + 24) * 4;
    expect(field.data[centerIdx]).toBe(128);
    expect(field.data[centerIdx + 1]).toBe(128);
    expect(field.data[centerIdx + 3]).toBe(255);

    // Top-middle bezel pixel must refract vertically (G != 128)
    const topBezelIdx = (3 * 48 + 24) * 4;
    expect(field.data[topBezelIdx + 1]).not.toBe(128);
  });

  it('computes Fresnel-weighted Blinn-Phong specular highlight and pointer optics', () => {
    const direct = fresnelSpecularIrradiance(
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: 1 },
      { x: 0, y: 0, z: 1 }
    );
    const grazing = fresnelSpecularIrradiance(
      { x: 0.7, y: 0, z: 0.714 },
      { x: -0.7, y: 0, z: 0.714 },
      { x: 0.7, y: 0, z: 0.714 }
    );
    expect(direct).toBeGreaterThan(0);
    expect(grazing).toBeGreaterThan(0);

    const opt = computePointerOptics(0.9, 0.1, 4);
    expect(opt.lightXPercent).toBe(90);
    expect(opt.lightYPercent).toBe(10);
    expect(opt.rotateXDeg).toBeGreaterThan(0);
    expect(opt.rotateYDeg).toBeGreaterThan(0);
  });
});
