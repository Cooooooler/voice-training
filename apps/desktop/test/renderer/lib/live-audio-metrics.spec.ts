import {
  SPECTRUM_MIN_DB,
  downsampleByTwo,
  downsampleSpectrogramRow,
  downsampleSpectrum,
  harmonicPercent,
  harmonicsFromSpectrum,
  measureTimeDomain,
  normalizeDb,
  pitchPercent,
  volumePercent,
} from '@/lib/realtime-analysis';
import { describe, expect, it } from 'vitest';

describe('realtime-analysis', () => {
  it('measures RMS and peak levels, treating silence as null dB', () => {
    const loud = measureTimeDomain(new Float32Array([0.5, -0.5, 0.5, -0.5]));
    expect(loud.rms).toBeCloseTo(0.5);
    expect(loud.peak).toBeCloseTo(0.5);
    expect(loud.rmsDb).toBeCloseTo(-6.0206, 3);
    expect(loud.peakDb).toBeCloseTo(-6.0206, 3);

    const silent = measureTimeDomain(new Float32Array(8));
    expect(silent.rms).toBe(0);
    expect(silent.peak).toBe(0);
    expect(silent.rmsDb).toBeNull();
    expect(silent.peakDb).toBeNull();

    const empty = measureTimeDomain(new Float32Array(0));
    expect(empty.rms).toBe(0);
    expect(empty.rmsDb).toBeNull();
  });

  it('decimates time-domain samples for pitch detection', () => {
    const output = new Float32Array(3);
    const result = downsampleByTwo([1, 2, 3, 4, 5, 6], output);
    expect(result).toBe(output);
    expect(Array.from(output)).toEqual([1, 3, 5]);

    const extra = new Float32Array(4);
    downsampleByTwo([7, 8, 9, 10], extra);
    expect(Array.from(extra)).toEqual([7, 9, 0, 0]);
  });

  it('reads H1-H5 levels around k times the detected pitch', () => {
    const spectrum = new Float32Array(1025).fill(-90);
    const centers = [9, 17, 26, 34, 43];
    const levels = [-20, -25, -30, -40, -50];
    centers.forEach((bin, i) => {
      spectrum[bin] = levels[i];
    });
    expect(harmonicsFromSpectrum(spectrum, 48000, 2048, 200)).toEqual(levels);

    const outOfRange = new Float32Array(1024).fill(-90);
    outOfRange[256] = -10;
    outOfRange[512] = -20;
    outOfRange[768] = -30;
    expect(harmonicsFromSpectrum(outOfRange, 4000, 2048, 500)).toEqual([
      -10,
      -20,
      -30,
      null,
      null,
    ]);

    expect(harmonicsFromSpectrum(spectrum, 48000, 2048, -1)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(harmonicsFromSpectrum(spectrum, 48000, 2048, Number.NaN)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(harmonicsFromSpectrum([], 48000, 2048, 200)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it('downsamples spectrum and spectrogram rows into fixed bins', () => {
    const spectrum = [-10, -20, -30, -40, -50, -60, -70, -80, -90];
    expect(downsampleSpectrum(spectrum, 48000, 2048, 3)).toEqual([
      -20, -50, -80,
    ]);
    expect(downsampleSpectrum([], 48000, 2048, 3)).toEqual([]);
    expect(downsampleSpectrum(spectrum, 48000, 2048, 0)).toEqual([]);
    expect(
      downsampleSpectrum(
        [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY],
        48000,
        2048,
        1,
      ),
    ).toEqual([SPECTRUM_MIN_DB]);

    const row = downsampleSpectrogramRow(spectrum, 48000, 2048, 3);
    expect(row).toHaveLength(3);
    expect(row[0]).toBeCloseTo(80 / 90);
    expect(row[1]).toBeCloseTo(50 / 90);
    expect(row[2]).toBeCloseTo(20 / 90);
    expect(downsampleSpectrogramRow([], 48000, 2048, 3)).toEqual([]);
    expect(downsampleSpectrogramRow(spectrum, 48000, 2048, 0)).toEqual([]);

    const fallbackBins = downsampleSpectrum([-20, -40], 0, 0, 1);
    expect(fallbackBins).toEqual([-30]);
  });

  it('maps levels and pitch to clamped UI percentages', () => {
    expect(normalizeDb(null, -90, -10)).toBe(0);
    expect(normalizeDb(Number.NaN, -90, -10)).toBe(0);
    expect(normalizeDb(-120, -90, -10)).toBe(0);
    expect(normalizeDb(0, -90, -10)).toBe(1);
    expect(normalizeDb(-50, -90, -10)).toBe(0.5);
    expect(normalizeDb(-50, 0, 0)).toBe(0);

    expect(pitchPercent(null)).toBe(0);
    expect(pitchPercent(70)).toBe(0);
    expect(pitchPercent(195)).toBe(50);
    expect(pitchPercent(500)).toBe(100);

    expect(volumePercent(null)).toBe(0);
    expect(volumePercent(-60)).toBe(0);
    expect(volumePercent(-30)).toBe(50);
    expect(volumePercent(10)).toBe(100);
    expect(harmonicPercent(-50)).toBe(50);
  });
});
