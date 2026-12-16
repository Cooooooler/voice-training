import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as baseTest, vi } from 'vitest';

/**
 * 主进程 spec 的公共夹具：每个用例一份临时数据根，并让 VT_DATA_ROOT 指向它。
 * 用例结束时删目录、恢复环境变量，spec 里不再手写 mkdtemp / stubEnv / rm。
 */
export const test = baseTest.extend(
  'dataRoot',
  { auto: true },
  // Vitest 要求夹具第一参必须是对象解构；本夹具无依赖，空解构是必要的
  // eslint-disable-next-line no-empty-pattern
  async ({}, { onCleanup }) => {
    const root = await mkdtemp(join(tmpdir(), 'vt-main-'));
    vi.stubEnv('VT_DATA_ROOT', root);
    onCleanup(async () => {
      vi.unstubAllEnvs();
      await rm(root, { recursive: true, force: true });
    });
    return root;
  },
);
