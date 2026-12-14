import { CATS } from '@vt/core';
import type { CatKey } from '@vt/shared';
import { theme as antdThemeApi } from 'antd';
import { describe, expect, it } from 'vitest';
import {
  CAT_DARK,
  HEAT,
  PAGE_VARS,
  buildAntdTheme,
  catColor,
  type ColorMode,
} from './tokens';

describe('catColor', () => {
  it('浅色使用课程分类原色，深色使用提亮色', () => {
    const keys = Object.keys(CATS) as CatKey[];
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(catColor(key, 'light')).toBe(CATS[key].color);
      expect(catColor(key, 'dark')).toBe(CAT_DARK[key]);
    }
    expect(catColor('relax', 'light')).toBe('#6aa9ff');
    expect(catColor('relax', 'dark')).toBe('#6fa4ff');
  });
});

describe('buildAntdTheme', () => {
  it('浅色与深色切换 algorithm 与核心 token', () => {
    const light = buildAntdTheme('light');
    const dark = buildAntdTheme('dark');

    expect(light.algorithm).toBe(antdThemeApi.defaultAlgorithm);
    expect(dark.algorithm).toBe(antdThemeApi.darkAlgorithm);

    expect(light.token?.colorPrimary).toBe('#5b5bd6');
    expect(dark.token?.colorPrimary).toBe('#8f8ff0');
    expect(light.token?.colorInfo).toBe('#5b5bd6');
    expect(dark.token?.colorInfo).toBe('#8f8ff0');
    expect(light.token?.colorBgLayout).toBe(PAGE_VARS.light['--vt-page-bg']);
    expect(dark.token?.colorBgLayout).toBe(PAGE_VARS.dark['--vt-page-bg']);
    expect(light.token?.colorBgContainer).toBe('#ffffff');
    expect(dark.token?.colorBgContainer).toBe('#1c1b23');
    expect(light.token?.colorText).toBe('#22212a');
    expect(dark.token?.colorText).toBe('#eceaf3');
    expect(light.token?.borderRadius).toBe(10);
    expect(dark.token?.borderRadiusLG).toBe(14);
    expect(light.token?.fontSize).toBe(14);
    expect(light.token?.controlHeight).toBe(34);
    expect(light.components?.Segmented?.itemSelectedBg).toBe('#5b5bd6');
    expect(dark.components?.Segmented?.itemSelectedBg).toBe('#3a3852');
  });
});

describe('HEAT 与 PAGE_VARS', () => {
  it('同时提供浅色和深色两套完整结构', () => {
    for (const mode of ['light', 'dark'] as ColorMode[]) {
      expect(Object.keys(HEAT[mode]).sort()).toEqual([
        'empty',
        'full',
        'off',
        'partial',
        'today',
        'track',
      ]);
      for (const value of Object.values(HEAT[mode])) {
        expect(typeof value).toBe('string');
        expect(value.length).toBeGreaterThan(0);
      }
      expect(HEAT[mode].off).toBe('transparent');

      expect(Object.keys(PAGE_VARS[mode]).sort()).toEqual([
        '--vt-accent',
        '--vt-accent-soft',
        '--vt-line',
        '--vt-page-bg',
      ]);
      for (const value of Object.values(PAGE_VARS[mode])) {
        expect(value).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }

    expect(HEAT.light.full).toBe('#5b5bd6');
    expect(HEAT.dark.full).toBe('#8f8ff0');
    expect(PAGE_VARS.light['--vt-page-bg']).toBe('#f6f5f7');
    expect(PAGE_VARS.dark['--vt-page-bg']).toBe('#141319');
  });
});
