import {
  CAT_DARK,
  CAT_LIGHT,
  COLOR_CARD,
  HARMONICS_PALETTE,
  HEAT,
  PAGE_VARS,
  PITCH_PALETTE,
  SPECTROGRAM_PALETTE,
  SPECTRUM_PALETTE,
  UI_VARS,
  VOLUME_PALETTE,
} from '@/theme/tokens';
import { describe, expect, it } from 'vitest';

describe('暖石色板', () => {
  it('浅色色卡是暖石纸面、墨色与陶土信号', () => {
    expect(COLOR_CARD.light).toEqual({
      paper: '#F4EFE6',
      card: '#FBF8F2',
      ink: '#221F1A',
      clay: '#A4442A',
      stone: '#DCD2C1',
    });
  });

  it('深色色卡是炭夜、余烬与暖白', () => {
    expect(COLOR_CARD.dark).toEqual({
      night: '#1C1916',
      card: '#232019',
      ink: '#EDE6DA',
      ember: '#D9784F',
      stone: '#3A342C',
    });
  });

  it('页面与表面 token 从色卡派生并映射到语义角色', () => {
    expect(PAGE_VARS.light['--vt-page-bg']).toBe(COLOR_CARD.light.paper);
    expect(UI_VARS.light['--vt-surface']).toBe(COLOR_CARD.light.card);
    expect(UI_VARS.light['--vt-ink']).toBe(COLOR_CARD.light.ink);
    expect(PAGE_VARS.light['--vt-accent']).toBe(COLOR_CARD.light.clay);

    expect(PAGE_VARS.dark['--vt-page-bg']).toBe(COLOR_CARD.dark.night);
    expect(UI_VARS.dark['--vt-surface']).toBe(COLOR_CARD.dark.card);
    expect(UI_VARS.dark['--vt-ink']).toBe(COLOR_CARD.dark.ink);
    expect(PAGE_VARS.dark['--vt-accent']).toBe(COLOR_CARD.dark.ember);
  });

  it('热力图与实时图表各自有完整的深浅两套色值', () => {
    for (const mode of ['light', 'dark'] as const) {
      for (const group of [
        CAT_LIGHT,
        CAT_DARK,
        PITCH_PALETTE[mode],
        HARMONICS_PALETTE[mode],
        VOLUME_PALETTE[mode],
        SPECTRUM_PALETTE[mode],
        HEAT[mode],
      ]) {
        for (const value of Object.values(group)) {
          expect(typeof value).toBe('string');
          expect(value.length).toBeGreaterThan(0);
        }
      }
    }
    expect(PITCH_PALETTE.light.point).toBe('#8A3A24');
    expect(VOLUME_PALETTE.light.line).toBe(COLOR_CARD.light.clay);
    expect(SPECTRUM_PALETTE.light.envelope).toBe(COLOR_CARD.light.clay);
    expect(SPECTROGRAM_PALETTE.stops.length).toBeGreaterThanOrEqual(8);
    expect(SPECTROGRAM_PALETTE.stops[0]).toBe(COLOR_CARD.dark.night);
    expect(HEAT.light.full).toBe(COLOR_CARD.light.clay);
    expect(HEAT.dark.full).toBe(COLOR_CARD.dark.ember);
  });

  it('深浅两套色板不是同一份值', () => {
    expect(HEAT.light).not.toEqual(HEAT.dark);
    expect(PITCH_PALETTE.light).not.toEqual(PITCH_PALETTE.dark);
    expect(VOLUME_PALETTE.light).not.toEqual(VOLUME_PALETTE.dark);
    expect(SPECTRUM_PALETTE.light).not.toEqual(SPECTRUM_PALETTE.dark);
    expect(HARMONICS_PALETTE.light).not.toEqual(HARMONICS_PALETTE.dark);
  });
});
