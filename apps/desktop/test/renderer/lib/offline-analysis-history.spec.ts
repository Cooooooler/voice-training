import {
  alignPitchToRows,
  buildOfflineHistory,
  downsamplePitchHistory,
  downsampleSpectrogram,
  downsampleVolumeHistory,
  durationLabel,
  voicedShareLabel,
} from '@/components/analysis/offline-history';
import { describe, expect, it } from 'vitest';

describe('downsamplePitchHistory', () => {
  it('空输入或非正 points 返回空数组', () => {
    expect(downsamplePitchHistory([])).toEqual([]);
    expect(downsamplePitchHistory([], 4)).toEqual([]);
    expect(downsamplePitchHistory([100, 200], 0)).toEqual([]);
    expect(downsamplePitchHistory([100, 200], -3)).toEqual([]);
  });

  it('短于 points 时左补 null，并清洗无效值', () => {
    expect(downsamplePitchHistory([120, null, 200], 5)).toEqual([
      null,
      null,
      120,
      null,
      200,
    ]);
    expect(
      downsamplePitchHistory(
        [0, -20, Number.NaN, Number.POSITIVE_INFINITY, 150],
        5,
      ),
    ).toEqual([null, null, null, null, 150]);
    expect(downsamplePitchHistory([100, 200, 300], 3)).toEqual([100, 200, 300]);
  });

  it('长于 points 时每桶取最后一个有效值，整桶无声保持 null', () => {
    // 6 → 3 桶：[0,2) [2,4) [4,6)
    expect(downsamplePitchHistory([100, 120, null, -5, 300, 250], 3)).toEqual([
      120,
      null,
      250,
    ]);
    // 7 → 3 桶：[0,2) [2,4) [4,7)
    expect(
      downsamplePitchHistory([90, 100, 110, 120, null, 200, 210], 3),
    ).toEqual([100, 120, 210]);
    // 桶尾的无效值回退到桶内更早的有效值
    expect(
      downsamplePitchHistory([100, null, 180, 0, 200, Number.NaN], 3),
    ).toEqual([100, 180, 200]);
  });
});

describe('downsampleVolumeHistory', () => {
  it('空输入或非正 points 返回空数组', () => {
    expect(downsampleVolumeHistory([])).toEqual([]);
    expect(downsampleVolumeHistory([], 4)).toEqual([]);
    expect(downsampleVolumeHistory([-20], 0)).toEqual([]);
    expect(downsampleVolumeHistory([-20], -1)).toEqual([]);
  });

  it('短于 points 时左补 null，并清洗非有限值', () => {
    expect(downsampleVolumeHistory([-10, null], 4)).toEqual([
      null,
      null,
      -10,
      null,
    ]);
    expect(
      downsampleVolumeHistory(
        [Number.NaN, -12, Number.NEGATIVE_INFINITY, -20],
        4,
      ),
    ).toEqual([null, -12, null, -20]);
  });

  it('每桶按功率平均（10·log10 均值）而不是 dB 算术平均', () => {
    expect(downsampleVolumeHistory([-30, -30], 1)[0]).toBeCloseTo(-30, 10);
    expect(downsampleVolumeHistory([null, -20], 1)[0]).toBeCloseTo(-20, 10);
    const average = downsampleVolumeHistory([-20, -40], 1)[0];
    expect(average).toBeCloseTo(
      10 * Math.log10((Math.pow(10, -2) + Math.pow(10, -4)) / 2),
      10,
    );
  });

  it('整桶 null 保持 null，桶内 null 不参与平均', () => {
    const [silent, single, mixed] = downsampleVolumeHistory(
      [null, null, -12, null, -24, -18],
      3,
    );
    expect(silent).toBeNull();
    expect(single).toBeCloseTo(-12, 10);
    expect(mixed).toBeCloseTo(
      10 * Math.log10((Math.pow(10, -2.4) + Math.pow(10, -1.8)) / 2),
      10,
    );
  });
});

describe('downsampleSpectrogram', () => {
  it('空输入或非正 targetRows 返回空数组', () => {
    expect(downsampleSpectrogram([])).toEqual([]);
    expect(downsampleSpectrogram([], 4)).toEqual([]);
    expect(downsampleSpectrogram([[1, 2]], 0)).toEqual([]);
    expect(downsampleSpectrogram([[1, 2]], -2)).toEqual([]);
  });

  it('行数不超过目标时原样拷贝每一行', () => {
    const rows = [
      [0.1, 0.2],
      [0.3, 0.4],
    ];
    const shortened = downsampleSpectrogram(rows, 3);
    expect(shortened).toEqual(rows);
    expect(shortened[0]).not.toBe(rows[0]);
    expect(downsampleSpectrogram(rows, 2)).toEqual(rows);
  });

  it('降采样时逐列取桶内平均', () => {
    expect(
      downsampleSpectrogram(
        [
          [1, 2],
          [3, 4],
          [10, 20],
          [30, 40],
        ],
        2,
      ),
    ).toEqual([
      [2, 3],
      [20, 30],
    ]);
  });

  it('列数按最宽行计算，桶内缺列计 0', () => {
    expect(downsampleSpectrogram([[1], [3], [10, 20], [30]], 2)).toEqual([
      [2, 0],
      [20, 20],
    ]);
  });

  it('桶内非有限值不参与列平均，全无效列记 0', () => {
    expect(
      downsampleSpectrogram(
        [
          [Number.NaN, 4],
          [2, Number.POSITIVE_INFINITY],
        ],
        1,
      ),
    ).toEqual([[2, 4]]);
    expect(
      downsampleSpectrogram(
        [
          [Number.NaN, Number.NaN],
          [Number.NaN, 1],
        ],
        1,
      ),
    ).toEqual([[0, 1]]);
  });
});

describe('alignPitchToRows', () => {
  it('rowCount 非正时返回空数组', () => {
    expect(alignPitchToRows([100, 200], 0)).toEqual([]);
    expect(alignPitchToRows([100, 200], -2)).toEqual([]);
    expect(alignPitchToRows([], 0)).toEqual([]);
  });

  it('空历史返回与行数等长的全 null', () => {
    expect(alignPitchToRows([], 3)).toEqual([null, null, null]);
  });

  it('历史短于行数时左补 null 右对齐，并清洗无效值', () => {
    expect(alignPitchToRows([120, null, 200], 5)).toEqual([
      null,
      null,
      120,
      null,
      200,
    ]);
    expect(alignPitchToRows([-1, 0, 150], 5)).toEqual([
      null,
      null,
      null,
      null,
      150,
    ]);
    expect(alignPitchToRows([100, 200], 2)).toEqual([100, 200]);
  });

  it('历史长于行数时按桶取最后一个有效值', () => {
    expect(alignPitchToRows([100, 120, null, -5, 300, 250], 3)).toEqual([
      120,
      null,
      250,
    ]);
    expect(alignPitchToRows([90, 100, 110, 120, null, 200, 210], 3)).toEqual([
      100, 120, 210,
    ]);
  });
});

function sampleFrames(count: number) {
  const pitchHistory = Array.from({ length: count }, (_, index) =>
    index % 10 === 0 ? null : 150 + (index % 80),
  );
  const rmsHistory = Array.from({ length: count }, (_, index) =>
    index % 10 === 0 ? null : -36 + (index % 24),
  );
  const spectrogram = Array.from({ length: count }, (_, row) =>
    Array.from({ length: 72 }, (_, column) => (row % 50) / 50 + column / 100),
  );
  return { pitchHistory, rmsHistory, spectrogram };
}

describe('buildOfflineHistory', () => {
  it('1500 帧样例降采样为 143 个音高/音量点、96 行 72 列声谱图与 96 个对齐基频', () => {
    const frames = sampleFrames(1500);
    const history = buildOfflineHistory(frames);
    expect(history.pitch).toHaveLength(143);
    expect(history.rms).toHaveLength(143);
    expect(history.spectrogram).toHaveLength(96);
    expect(history.spectrogram.every((row) => row.length === 72)).toBe(true);
    expect(history.spectrogramPitch).toHaveLength(96);
    expect(history.pitch).toEqual(downsamplePitchHistory(frames.pitchHistory));
    expect(history.rms).toEqual(downsampleVolumeHistory(frames.rmsHistory));
    expect(history.spectrogram).toEqual(
      downsampleSpectrogram(frames.spectrogram),
    );
    expect(history.spectrogramPitch).toEqual(
      alignPitchToRows(frames.pitchHistory, 96),
    );
  });

  it('空历史返回空数组且声谱图对齐结果为空', () => {
    expect(
      buildOfflineHistory({
        pitchHistory: [],
        rmsHistory: [],
        spectrogram: [],
      }),
    ).toEqual({
      pitch: [],
      rms: [],
      spectrogram: [],
      spectrogramPitch: [],
    });
  });
});

describe('durationLabel', () => {
  it('非正或非有限时长返回 0 秒', () => {
    expect(durationLabel(0)).toBe('0 秒');
    expect(durationLabel(-5)).toBe('0 秒');
    expect(durationLabel(Number.NaN)).toBe('0 秒');
    expect(durationLabel(Number.POSITIVE_INFINITY)).toBe('0 秒');
  });

  it('60 秒以内保留一位小数并四舍五入', () => {
    expect(durationLabel(12.34)).toBe('12.3 秒');
    expect(durationLabel(30.06)).toBe('30.1 秒');
    expect(durationLabel(0.04)).toBe('0 秒');
    expect(durationLabel(59.94)).toBe('59.9 秒');
  });

  it('整分钟不显示秒数', () => {
    expect(durationLabel(60)).toBe('1 分钟');
    expect(durationLabel(119.6)).toBe('2 分钟');
  });

  it('超过一分钟按分加秒展示', () => {
    expect(durationLabel(75)).toBe('1 分 15 秒');
    expect(durationLabel(125.4)).toBe('2 分 5 秒');
  });
});

describe('voicedShareLabel', () => {
  it('帧数非正或非有限时返回占位符', () => {
    expect(voicedShareLabel(0, 0)).toBe('—');
    expect(voicedShareLabel(-10, 5)).toBe('—');
    expect(voicedShareLabel(Number.NaN, 5)).toBe('—');
  });

  it('占比四舍五入到整数百分比', () => {
    expect(voicedShareLabel(1500, 1200)).toBe('80%');
    expect(voicedShareLabel(3, 1)).toBe('33%');
    expect(voicedShareLabel(3, 2)).toBe('67%');
    expect(voicedShareLabel(1500, 0)).toBe('0%');
  });

  it('脏数据钳制在 0–100%', () => {
    expect(voicedShareLabel(1000, 2000)).toBe('100%');
    expect(voicedShareLabel(1000, -50)).toBe('0%');
  });
});
