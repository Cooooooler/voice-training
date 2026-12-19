import {
  PITCH_CHART_MAX_HZ,
  PITCH_CHART_MIN_HZ,
  PITCH_HISTORY_POINTS,
  PITCH_HISTORY_SECONDS,
  PITCH_ZONES,
  REALTIME_SAMPLE_INTERVAL_MS,
  SPECTROGRAM_FREQ_TICKS,
  SPECTROGRAM_MAX_HZ,
  SPECTROGRAM_MIN_HZ,
  SPECTRUM_CHART_MAX_DB,
  SPECTRUM_CHART_MAX_HZ,
  SPECTRUM_DISPLAY_OFFSET_DB,
  SPECTRUM_ENVELOPE_POINTS,
  SPECTRUM_FREQ_TICKS,
  SPECTRUM_LEVEL_TICKS,
  SPECTRUM_MIN_DB,
  SPECTRUM_PEAK_DECAY_DB,
  VOLUME_CHART_MAX_DB,
  VOLUME_CHART_MIN_DB,
  VOLUME_DISPLAY_OFFSET_DB,
  VOLUME_HISTORY_POINTS,
  VOLUME_HISTORY_SECONDS,
  alignPitchHistory,
  buildSpectrogramRamp,
  buildSpectrumCurves,
  downsampleSpectrogramRow,
  downsampleSpectrum,
  erbRate,
  harmonicPercent,
  harmonicQuadrantRatio,
  normalizeDb,
  pitchChartRatio,
  pitchPercent,
  pitchSegments,
  sampleSpectrogramColor,
  spectrogramDisplayLevel,
  spectrogramFrequencyRatio,
  spectrumDisplayDb,
  spectrumFrequencyRatio,
  spectrumHzAtRatio,
  spectrumLevelRatio,
  spectrumMarker,
  updateSpectrumPeak,
  volumeChartRatio,
  volumeLevelDb,
  volumePercent,
  volumeSegments,
} from '@/lib/realtime-analysis';
import type { VoiceQuadrant } from '@vt/core';
import { describe, expect, it } from 'vitest';

describe('realtime-analysis', () => {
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

    const fftBins = new Array<number>(1025).fill(SPECTRUM_MIN_DB);
    for (let bin = 4; bin < 20; bin++) fftBins[bin] = -10;
    const row = downsampleSpectrogramRow(fftBins, 48000, 2048, 3);
    expect(row).toHaveLength(3);
    expect(row[0]).toBeCloseTo(84.705882 / 90, 4);
    expect(row[1]).toBe(0);
    expect(row[2]).toBe(0);
    expect(downsampleSpectrogramRow([-10, -100, -100], 0, 0, 3)).toEqual([
      1, 0, 0,
    ]);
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

  it('maps pitch onto the 50-450 Hz chart and splits voiced runs at gaps', () => {
    expect(PITCH_HISTORY_SECONDS).toBe(10);
    expect(REALTIME_SAMPLE_INTERVAL_MS).toBe(70);
    expect(PITCH_HISTORY_POINTS).toBe(143);
    expect(PITCH_ZONES.map((zone) => zone.label)).toEqual([
      '男性',
      '中性',
      '女性',
    ]);
    expect(PITCH_ZONES[0]).toMatchObject({ minHz: 90, maxHz: 145 });
    expect(PITCH_ZONES[1]).toMatchObject({ minHz: 145, maxHz: 175 });
    expect(PITCH_ZONES[2]).toMatchObject({ minHz: 175, maxHz: 275 });

    expect(pitchChartRatio(PITCH_CHART_MIN_HZ)).toBe(0);
    expect(pitchChartRatio(250)).toBe(0.5);
    expect(pitchChartRatio(PITCH_CHART_MAX_HZ)).toBe(1);
    expect(pitchChartRatio(10)).toBe(0);
    expect(pitchChartRatio(900)).toBe(1);

    expect(pitchSegments([])).toEqual([]);
    expect(pitchSegments([null, Number.NaN])).toEqual([]);
    expect(
      pitchSegments([180, null, 200, 210, Number.POSITIVE_INFINITY, 220]),
    ).toEqual([
      [{ index: 0, hz: 180 }],
      [
        { index: 2, hz: 200 },
        { index: 3, hz: 210 },
      ],
      [{ index: 5, hz: 220 }],
    ]);
  });

  it('maps rolling RMS volume onto the 10-100 dB chart and splits gaps', () => {
    expect(VOLUME_HISTORY_SECONDS).toBe(10);
    expect(VOLUME_HISTORY_POINTS).toBe(143);
    expect(VOLUME_CHART_MIN_DB).toBe(10);
    expect(VOLUME_CHART_MAX_DB).toBe(100);
    expect(VOLUME_DISPLAY_OFFSET_DB).toBe(100);

    expect(volumeLevelDb(null)).toBe(10);
    expect(volumeLevelDb(Number.NaN)).toBe(10);
    expect(volumeLevelDb(-120)).toBe(10);
    expect(volumeLevelDb(-55)).toBe(45);
    expect(volumeLevelDb(-20)).toBe(80);
    expect(volumeLevelDb(0)).toBe(100);
    expect(volumeLevelDb(15)).toBe(100);
    expect(volumeChartRatio(null)).toBe(0);
    expect(volumeChartRatio(-55)).toBeCloseTo(35 / 90, 5);
    expect(volumeChartRatio(-20)).toBeCloseTo(70 / 90, 5);
    expect(volumeChartRatio(0)).toBe(1);

    expect(volumeSegments([])).toEqual([]);
    expect(volumeSegments([null, Number.NaN])).toEqual([]);
    expect(
      volumeSegments([-50, null, -30, -25, Number.POSITIVE_INFINITY, -20]),
    ).toEqual([
      [{ index: 0, db: -50 }],
      [
        { index: 2, db: -30 },
        { index: 3, db: -25 },
      ],
      [{ index: 5, db: -20 }],
    ]);
  });

  it('maps quadrant ratios around the core thresholds', () => {
    const softBright: VoiceQuadrant = {
      quality: 'soft',
      brightness: 'bright',
      label: '轻柔且明亮',
    };
    const pressedDark: VoiceQuadrant = {
      quality: 'pressed',
      brightness: 'dark',
      label: '紧致且深色',
    };
    expect(harmonicQuadrantRatio(null, 0)).toBeNull();
    const softPoint = harmonicQuadrantRatio(softBright, -3.5);
    expect(softPoint?.y).toBe(0.82);
    expect(softPoint?.x).toBeCloseTo(0.52625, 5);
    expect(harmonicQuadrantRatio(softBright, -4)?.x).toBe(0.5);
    expect(harmonicQuadrantRatio(softBright, -12)?.x).toBeCloseTo(0.08, 5);
    const pressedPoint = harmonicQuadrantRatio(pressedDark, 4);
    expect(pressedPoint?.x).toBeCloseTo(0.92, 5);
    expect(pressedPoint?.y).toBe(0.18);
    expect(harmonicQuadrantRatio(pressedDark, 99)?.x).toBeCloseTo(0.92, 5);
    expect(harmonicQuadrantRatio(softBright, null, -12)?.x).toBeCloseTo(
      0.92,
      5,
    );
    expect(harmonicQuadrantRatio(pressedDark, null, 12)?.x).toBeCloseTo(
      0.08,
      5,
    );
    expect(harmonicQuadrantRatio(softBright, null, null)?.x).toBe(0.75);
    expect(harmonicQuadrantRatio(pressedDark, null, Number.NaN)?.x).toBe(0.25);
  });

  it('maps frequency onto the ERB axis and amplitude onto the 0-100 dB scale', () => {
    expect(erbRate(0)).toBe(0);
    expect(erbRate(-100)).toBe(0);
    expect(erbRate(Number.NaN)).toBe(0);
    expect(erbRate(1000)).toBeCloseTo(21.4 * Math.log10(1 + 4.37), 10);
    expect(spectrumFrequencyRatio(0)).toBe(0);
    expect(spectrumFrequencyRatio(-10)).toBe(0);
    expect(spectrumFrequencyRatio(175)).toBeCloseTo(0.1947, 3);
    expect(spectrumFrequencyRatio(SPECTRUM_CHART_MAX_HZ)).toBe(1);
    expect(spectrumFrequencyRatio(8000)).toBe(1);
    expect(spectrumHzAtRatio(0)).toBe(0);
    expect(spectrumHzAtRatio(1)).toBeCloseTo(SPECTRUM_CHART_MAX_HZ, 6);
    expect(spectrumHzAtRatio(-1)).toBe(0);
    expect(spectrumHzAtRatio(2)).toBeCloseTo(SPECTRUM_CHART_MAX_HZ, 6);
    expect(spectrumHzAtRatio(Number.NaN)).toBe(0);
    expect(spectrumFrequencyRatio(spectrumHzAtRatio(0.5))).toBeCloseTo(0.5, 10);
    expect(spectrumHzAtRatio(spectrumFrequencyRatio(175))).toBeCloseTo(175, 6);
    expect(SPECTRUM_FREQ_TICKS).toEqual([
      0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000,
    ]);
    expect(SPECTRUM_LEVEL_TICKS).toEqual([0, 20, 40, 60, 80, 100]);
    expect(SPECTRUM_DISPLAY_OFFSET_DB).toBe(100);
    expect(SPECTRUM_CHART_MAX_DB).toBe(100);
    expect(SPECTRUM_PEAK_DECAY_DB).toBe(0.5);
    expect(spectrumDisplayDb(Number.NaN)).toBe(0);
    expect(spectrumDisplayDb(-200)).toBe(0);
    expect(spectrumDisplayDb(-100)).toBe(0);
    expect(spectrumDisplayDb(-50)).toBe(50);
    expect(spectrumDisplayDb(0)).toBe(100);
    expect(spectrumDisplayDb(20)).toBe(100);
    expect(spectrumLevelRatio(0)).toBe(0);
    expect(spectrumLevelRatio(25)).toBe(0.25);
    expect(spectrumLevelRatio(100)).toBe(1);
    expect(spectrumLevelRatio(Number.NaN)).toBe(0);
  });

  it('holds spectrum peaks with decay and resets on length changes', () => {
    expect(updateSpectrumPeak([], [])).toEqual([]);
    expect(updateSpectrumPeak([-40, -80], [-60, -50])).toEqual([-40.5, -50]);
    expect(updateSpectrumPeak([-40, -80], [-60, -50], 0)).toEqual([-40, -50]);
    expect(updateSpectrumPeak([-40, -80], [-60, -50], -5)).toEqual([-40, -50]);
    expect(updateSpectrumPeak([-40, -80], [-60, -50], Number.NaN)).toEqual([
      -40, -50,
    ]);
    expect(updateSpectrumPeak([-40], [-60, -50])).toEqual([-60, -50]);
    expect(updateSpectrumPeak([Number.NaN, -100], [-70, Number.NaN])).toEqual([
      -70, -100,
    ]);
  });

  it('builds current and smoothed peak-hold curves from FFT bins', () => {
    expect(buildSpectrumCurves([], [], 48000, 4096)).toEqual({
      current: [],
      envelope: [],
    });
    expect(buildSpectrumCurves([-40], [], 48000, 4096)).toEqual({
      current: [],
      envelope: [],
    });
    expect(buildSpectrumCurves([-40, -50], [], 0, 4096)).toEqual({
      current: [],
      envelope: [],
    });
    expect(buildSpectrumCurves([-40, -50], [], 48000, 0)).toEqual({
      current: [],
      envelope: [],
    });
    const sampleRate = 8000;
    const fftSize = 16;
    const current = new Array<number>(9).fill(-200);
    current[1] = -50;
    current[4] = -20;
    current[8] = 0;
    const peak = new Array<number>(9).fill(-200);
    peak[1] = -30;
    peak[4] = -10;
    peak[8] = -40;
    const curves = buildSpectrumCurves(current, peak, sampleRate, fftSize);
    expect(curves.current).toHaveLength(8);
    expect(curves.current[0]).toEqual({
      x: spectrumFrequencyRatio(500),
      y: 0.5,
    });
    expect(curves.current[3].y).toBe(0.8);
    expect(curves.current[7]).toEqual({ x: 1, y: 1 });
    expect(curves.envelope).toHaveLength(SPECTRUM_ENVELOPE_POINTS);
    expect(curves.envelope[0].x).toBe(0);
    expect(curves.envelope[SPECTRUM_ENVELOPE_POINTS - 1].x).toBe(1);
    const ys = curves.envelope.map((point) => point.y);
    expect(Math.max(...ys)).toBeCloseTo(0.9, 6);
    expect(Math.min(...ys)).toBe(0);
    const fallback = buildSpectrumCurves(current, [], sampleRate, fftSize);
    expect(fallback.envelope).toEqual(
      buildSpectrumCurves(current, current, sampleRate, fftSize).envelope,
    );
    const emptyBins = new Array<number>(9).fill(Number.NaN);
    const flat = buildSpectrumCurves(emptyBins, emptyBins, sampleRate, fftSize);
    expect(flat.envelope).toHaveLength(SPECTRUM_ENVELOPE_POINTS);
    expect(flat.envelope.every((point) => point.y === 0)).toBe(true);
  });

  it('places the pitch marker on the envelope at the ERB frequency position', () => {
    const envelope = Array.from({ length: 101 }, (_, index) => ({
      x: index / 100,
      y: index / 100,
    }));
    expect(spectrumMarker(envelope, null)).toBeNull();
    expect(spectrumMarker(envelope, 0)).toBeNull();
    expect(spectrumMarker(envelope, Number.NaN)).toBeNull();
    expect(spectrumMarker([], 175)).toBeNull();
    const marker = spectrumMarker(envelope, 175);
    expect(marker?.x).toBeCloseTo(spectrumFrequencyRatio(175), 10);
    const index = Math.round(spectrumFrequencyRatio(175) * 100);
    expect(marker?.y).toBeCloseTo(index / 100, 10);
    const top = spectrumMarker(envelope, 8000);
    expect(top?.x).toBe(1);
    expect(top?.y).toBe(1);
  });

  it('maps spectrogram frequencies to the 100-3000 Hz ERB axis', () => {
    expect(SPECTROGRAM_MIN_HZ).toBe(100);
    expect(SPECTROGRAM_MAX_HZ).toBe(3000);
    expect(SPECTROGRAM_FREQ_TICKS).toEqual([
      100, 200, 300, 400, 500, 1000, 1500, 2000, 2500, 3000,
    ]);
    expect(spectrogramFrequencyRatio(Number.NaN)).toBe(0);
    expect(spectrogramFrequencyRatio(0)).toBe(0);
    expect(spectrogramFrequencyRatio(100)).toBe(0);
    expect(spectrogramFrequencyRatio(5000)).toBe(1);
    expect(spectrogramFrequencyRatio(3000)).toBe(1);
    const span = erbRate(3000) - erbRate(100);
    expect(spectrogramFrequencyRatio(500)).toBeCloseTo(
      (erbRate(500) - erbRate(100)) / span,
      10,
    );
    expect(spectrogramFrequencyRatio(1000)).toBeGreaterThan(
      spectrogramFrequencyRatio(500),
    );
  });

  it('aligns pitch samples to spectrogram rows and drops invalid readings', () => {
    expect(alignPitchHistory([180, 200], 0)).toEqual([]);
    expect(alignPitchHistory([180, 200], 4)).toEqual([null, null, 180, 200]);
    expect(alignPitchHistory([180, 200, 210], 2)).toEqual([200, 210]);
    expect(alignPitchHistory([180, null, Number.NaN, 0, -2, 220], 2)).toEqual([
      null,
      220,
    ]);
  });

  it('builds and samples the plasma spectrogram color ramp', () => {
    expect(buildSpectrogramRamp([], 4)).toEqual([]);
    expect(buildSpectrogramRamp(['#ff0000'], 0)).toEqual([]);
    expect(buildSpectrogramRamp(['#ff0000'], 2)).toEqual([
      '#ff0000',
      '#ff0000',
    ]);
    const ramp = buildSpectrogramRamp(['#000000', '#ff0000', '#ffffff'], 3);
    expect(ramp).toEqual([
      'rgb(0, 0, 0)',
      'rgb(255, 0, 0)',
      'rgb(255, 255, 255)',
    ]);
    expect(sampleSpectrogramColor(0.5, [])).toBe('transparent');
    expect(sampleSpectrogramColor(Number.NaN, ramp)).toBe('rgb(0, 0, 0)');
    expect(sampleSpectrogramColor(-1, ramp)).toBe('rgb(0, 0, 0)');
    expect(sampleSpectrogramColor(0.5, ramp)).toBe('rgb(255, 0, 0)');
    expect(sampleSpectrogramColor(2, ramp)).toBe('rgb(255, 255, 255)');
    expect(spectrogramDisplayLevel(Number.NaN)).toBe(0);
    expect(spectrogramDisplayLevel(-1)).toBe(0);
    expect(spectrogramDisplayLevel(0.5)).toBeCloseTo(Math.pow(0.5, 1.65), 10);
    expect(spectrogramDisplayLevel(1)).toBe(1);
  });
});
