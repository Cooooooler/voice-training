import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * 本地统一入口：把各 workspace 包的测试配置聚合成 projects。
 *
 * 用途：`pnpm test:projects` / `pnpm test:watch` 一次跑全仓，或
 * `npx vitest --project core` 按 project 选跑。CI 与 `pnpm test` 仍走 turbo
 * 逐包执行；覆盖率门禁在包内运行（`pnpm test:cov`）时生效。
 *
 * 项目列表按 workspace 约定自动发现（apps/* 与 packages/* 下的 vitest.config.*），
 * 新增包不需要改本文件。
 */
const ROOT = fileURLToPath(new URL('.', import.meta.url));
const CONFIG_FILES = [
  'vitest.config.ts',
  'vitest.config.mts',
  'vitest.config.js',
  'vitest.config.mjs',
];

function discoverProjects(): string[] {
  const projects: string[] = [];
  for (const base of ['apps', 'packages']) {
    let entries;
    try {
      entries = readdirSync(join(ROOT, base), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      for (const name of CONFIG_FILES) {
        const rel = join(base, entry.name, name);
        if (existsSync(join(ROOT, rel))) {
          projects.push(rel.replaceAll('\\', '/'));
          break;
        }
      }
    }
  }
  return projects.sort();
}

export default defineConfig({
  test: {
    projects: discoverProjects(),
  },
});
