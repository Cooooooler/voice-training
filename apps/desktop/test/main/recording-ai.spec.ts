import type { FemininityAnalysisResult } from '@vt/shared';
import { existsSync, promises as fsp } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect } from 'vitest';
import { closeDb } from '../../src/main/db';
import {
  listRecordingAi,
  paths,
  removeRecording,
  saveRecordingAi,
} from '../../src/main/storage';
import { test as it } from './main-fixture';

afterEach(() => {
  closeDb();
});

const BASE: FemininityAnalysisResult = {
  modelVersion: '2026-10-ncnn-fp16',
  vad: {
    sileroSegmentCount: 2,
    segments: [{ startSec: 0.1, endSec: 1.2 }],
    discardedBreathLikeCount: 1,
    trimmedSegmentCount: 0,
    speechSeconds: 1.1,
  },
  vfp: {
    standardScore: 72.5,
    windowCount: 1,
    windowDurationSec: 1.515,
    windows: [{ startSec: 0.1, endSec: 1.615, score: 72.5 }],
  },
  naturalness: {
    score: 66,
    windowCount: 1,
    windowDurationSec: 1.515,
    windows: [{ startSec: 0.1, endSec: 1.615, score: 66 }],
  },
  f0: {
    meanHz: 180,
    standardDeviationHz: 12,
    voicedFrameCount: 100,
    voicedWindowCount: 2,
    windowHz: [178, null, 182],
  },
  composite: {
    baseScore: 70,
    finalScore: 70,
    cap: null,
    rule: 'continuous',
    limited: false,
    boosted: false,
  },
};

const REL = 'R01/W01/a.webm';

describe('recording AI 分析结果持久化', () => {
  it('save / list 往返：写入后按原形状读回', async ({ dataRoot }) => {
    void dataRoot;
    const analyzedAt = await saveRecordingAi(REL, BASE);
    expect(typeof analyzedAt).toBe('number');
    expect(await listRecordingAi()).toEqual([
      { rel: REL, analyzedAt, result: BASE },
    ]);
  });

  it('同一录音再次保存是覆盖写，不产生第二条记录', async ({ dataRoot }) => {
    void dataRoot;
    const first = await saveRecordingAi(REL, BASE);
    const next: FemininityAnalysisResult = {
      ...BASE,
      vfp: { ...BASE.vfp, standardScore: 88 },
    };
    const second = await saveRecordingAi(REL, next);
    expect(second).toBeGreaterThanOrEqual(first);
    const items = await listRecordingAi();
    expect(items).toHaveLength(1);
    expect(items[0]).toEqual({ rel: REL, analyzedAt: second, result: next });
  });

  it('不同录音各存一条，list 全部返回', async ({ dataRoot }) => {
    void dataRoot;
    const other = 'R01/W02/b.webm';
    await saveRecordingAi(REL, BASE);
    await saveRecordingAi(other, BASE);
    const items = await listRecordingAi();
    expect(items.map((i) => i.rel).sort()).toEqual([REL, other].sort());
  });

  it('removeRecording 成功删除文件后联动删除对应分析记录', async ({
    dataRoot,
  }) => {
    void dataRoot;
    const file = join(paths().recDir, 'R01', 'W01', 'a.webm');
    await fsp.mkdir(join(paths().recDir, 'R01', 'W01'), { recursive: true });
    await fsp.writeFile(file, new Uint8Array([1]));
    await saveRecordingAi(REL, BASE);
    await saveRecordingAi('R01/W01/keep.webm', BASE);
    expect(await listRecordingAi()).toHaveLength(2);

    await removeRecording(REL);

    expect(existsSync(file)).toBe(false);
    expect((await listRecordingAi()).map((i) => i.rel)).toEqual([
      'R01/W01/keep.webm',
    ]);
  });

  it('非法 rel 被拒绝，且不会写入任何记录', async ({ dataRoot }) => {
    void dataRoot;
    for (const bad of ['../a.webm', 'W01/a.webm', 'a:b/c/d.webm', '']) {
      await expect(saveRecordingAi(bad, BASE)).rejects.toThrow('bad path');
    }
    expect(await listRecordingAi()).toEqual([]);
  });

  it('库文件不存在时 list 返回 [] 且不创建 data 目录或 db 文件', async ({
    dataRoot,
  }) => {
    void dataRoot;
    const p = paths();
    expect(existsSync(p.dbFile)).toBe(false);
    expect(await listRecordingAi()).toEqual([]);
    expect(existsSync(p.dbFile)).toBe(false);
    expect(existsSync(p.dataDir)).toBe(false);
  });

  it('无库时删除不存在的录音：失败且不顺手建库', async ({ dataRoot }) => {
    void dataRoot;
    await expect(removeRecording(REL)).rejects.toThrow();
    expect(existsSync(paths().dbFile)).toBe(false);
  });
});
