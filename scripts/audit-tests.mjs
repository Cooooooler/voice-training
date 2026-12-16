#!/usr/bin/env node
/**
 * 测试巡检：找出会随规模膨胀、却几乎不带回归价值的用例与布局。
 *
 * 1. 零断言：文件里没有任何 `expect(...)`，测试跑通与否不表达约束。
 * 2. 聚焦/跳过：`.only`（含链式修饰，如 it.only.each / it.concurrent.only）会让 CI 只跑一个子集；
 *    `.skip` / `.todo` / `.skipIf` 会把用例静默从门禁里摘掉，必须在提交前显式处置。
 * 3. 碎片化：spec 过小（行数或 it 块不足）说明它只是跟着某个源文件长出来的
 *    一对一影子文件。测试规模应当随「行为」增长，而不是随源文件数线性膨胀。
 * 4. 超长 spec：超过 450 行说明该按能力域拆分了（docs/testing.md 的上限）。
 * 5. 影子 spec：spec 文件名（去掉 .spec/.test 后缀）与某个源文件 stem 相同。
 * 6. 目录预算：单个目录堆 spec 的数量上限，避免又长出一条与源码目录一一对应的树。
 *
 * 3/5/6 是棘轮式守卫：存量豁免记录在 scripts/test-audit-baseline.json，
 * 每条豁免必须带非空理由；目录预算条目必须是 { cap, reason }。
 * 存量违规消失后条目必须删除，否则 --fail 会报「基线过期」。
 * 用 `node scripts/audit-tests.mjs --write-baseline --reason "说明"` 在当前状态下重建基线；
 * 新增豁免没有 --reason 时拒绝写入。
 *
 * 默认只报告（退出码 0）；加 `--fail` 时在发现违规或基线过期时以退出码 1 结束，
 * 供 CI 与 pre-push 使用。
 *
 * 扫描范围按 workspace 约定自动发现 apps 与 packages 下各包的 test 目录，
 * 新增包不需要改本脚本。
 */
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const BASELINE_PATH = path.join(ROOT, 'scripts/test-audit-baseline.json');
const WORKSPACE_DIRS = ['apps', 'packages'];
const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  'coverage',
  '.turbo',
  'out',
]);
// 类型级契约测试（*.test-d.ts）是纯类型文件，不参与运行时用例的碎片/影子/超长判定
const TEST_FILE = /\.(spec|test)\.[cm]?[jt]sx?$/;
const SRC_FILE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
// expect.assert / expect.soft / expect.poll 也是断言，零断言判定要一并计入
const EXPECT = /\bexpect(?:\.(?:assert|soft|poll))?\s*\(/g;
// 捕获 it.only( / it.only.each( / it.concurrent.only( / test.each(...).only 之类的链式修饰
const FOCUSED =
  /\b(?:it|test|describe)(?:\.[A-Za-z]+)*\.only\b|\b(?:it|test|describe)\.each\([^)]*\)\.only\b/g;
// skipIf 同样可能静默跳过（条件在 CI 上恒真/恒假时），一并拦截
const SKIPPED =
  /\b(?:it|test|describe)(?:\.[A-Za-z]+)*\.(?:skip|todo|skipIf)\b/g;
// 显式豁免：在文件里写 `audit-allow: shadow-spec` 并说明理由
const ALLOW_SHADOW = /audit-allow:\s*shadow-spec/;
const MIN_LINES = 40;
const MIN_IT_BLOCKS = 3;
const MAX_LINES = 450;
const DEFAULT_MAX_SPECS_PER_DIR = 14;
const IT_BLOCK = /^\s*(?:it|test)(?:\.[A-Za-z]+)*\s*\(/gm;

async function* walk(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (TEST_FILE.test(entry.name)) yield full;
  }
}

/** 与 walk 相同但不按测试文件过滤，用于收集源文件名 */
async function* walkAll(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walkAll(full);
    else yield full;
  }
}

/** 去掉注释后再计数，避免文档注释里的 `expect(...)` 之类造成误报 */
function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

function countMatches(text, re) {
  return (text.match(re) ?? []).length;
}

/** workspace 里所有带 test/ 目录的包；新包无需改本脚本 */
async function discoverTestRoots() {
  const roots = [];
  for (const base of WORKSPACE_DIRS) {
    let entries;
    try {
      entries = await readdir(path.join(ROOT, base), { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory()) continue;
      const testRoot = `${base}/${entry.name}/test`;
      const srcRoot = `${base}/${entry.name}/src`;
      if (existsSync(path.join(ROOT, testRoot))) {
        roots.push({ testRoot, srcRoot });
      }
    }
  }
  return roots;
}

const zeroAssertion = [];
const focused = [];
const skipped = [];
const fragments = [];
const oversized = [];
const shadowSpecs = [];
const perDir = new Map();
let total = 0;

const testRoots = await discoverTestRoots();

/** 收集每个包 src/ 下的文件名 stem，用于识别「影子 spec」 */
const srcStems = new Map();
for (const { srcRoot } of testRoots) {
  const stems = new Set();
  for await (const file of walkAll(path.join(ROOT, srcRoot))) {
    if (!SRC_FILE.test(file)) continue;
    stems.add(path.basename(file).replace(SRC_FILE, ''));
  }
  srcStems.set(srcRoot, stems);
}

/** 该 spec 是否是某个源文件的影子（去掉 .spec/.test 后缀后与源文件 stem 相同） */
function shadowOwnerOf(file) {
  const stem = path.basename(file).replace(TEST_FILE, '');
  for (const { testRoot, srcRoot } of testRoots) {
    const absTest = path.join(ROOT, testRoot);
    if (!file.startsWith(absTest + path.sep)) continue;
    if (srcStems.get(srcRoot)?.has(stem)) return srcRoot;
  }
  return null;
}

for (const { testRoot } of testRoots) {
  for await (const file of walk(path.join(ROOT, testRoot))) {
    total += 1;
    const raw = await readFile(file, 'utf8');
    const text = stripComments(raw);
    const expects = countMatches(text, EXPECT);
    const rel = path.relative(ROOT, file).replaceAll('\\', '/');

    if (countMatches(text, FOCUSED) > 0) focused.push(rel);
    if (countMatches(text, SKIPPED) > 0) skipped.push(rel);
    if (expects === 0) zeroAssertion.push(rel);

    const lines = raw.split('\n').length;
    const itBlocks = countMatches(text, IT_BLOCK);
    if (lines < MIN_LINES || itBlocks < MIN_IT_BLOCKS) {
      fragments.push({ file: rel, lines, itBlocks });
    }
    if (lines > MAX_LINES) oversized.push({ file: rel, lines });

    if (!ALLOW_SHADOW.test(raw)) {
      const owner = shadowOwnerOf(file);
      if (owner) shadowSpecs.push({ file: rel, srcRoot: owner });
    }

    const dir = path.dirname(rel);
    perDir.set(dir, (perDir.get(dir) ?? 0) + 1);
  }
}

function nonEmptyReason(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validDirEntry(entry) {
  return (
    !!entry &&
    typeof entry === 'object' &&
    Number.isInteger(entry.cap) &&
    entry.cap > DEFAULT_MAX_SPECS_PER_DIR &&
    nonEmptyReason(entry.reason)
  );
}

/** 基线：存量豁免。每条必须带理由，否则等于把守卫关掉。 */
async function readBaseline() {
  if (!existsSync(BASELINE_PATH)) {
    return { maxSpecsPerDir: {}, fragments: {}, shadows: {} };
  }
  const parsed = JSON.parse(await readFile(BASELINE_PATH, 'utf8'));
  return {
    maxSpecsPerDir: parsed.maxSpecsPerDir ?? {},
    fragments: parsed.fragments ?? {},
    shadows: parsed.shadows ?? {},
  };
}

const baseline = await readBaseline();
const invalidBaseline = [];
for (const [file, reason] of Object.entries(baseline.fragments)) {
  if (!nonEmptyReason(reason)) {
    invalidBaseline.push(`fragments["${file}"] 缺少非空理由`);
  }
}
for (const [file, reason] of Object.entries(baseline.shadows)) {
  if (!nonEmptyReason(reason)) {
    invalidBaseline.push(`shadows["${file}"] 缺少非空理由`);
  }
}
for (const [dir, entry] of Object.entries(baseline.maxSpecsPerDir)) {
  if (!validDirEntry(entry)) {
    invalidBaseline.push(
      `maxSpecsPerDir["${dir}"] 必须是 { cap: >${DEFAULT_MAX_SPECS_PER_DIR} 的整数, reason: 非空字符串 }`,
    );
  }
}

const newFragments = fragments.filter((f) => !(f.file in baseline.fragments));
const fragmentFiles = new Set(fragments.map((f) => f.file));
const staleFragments = Object.keys(baseline.fragments).filter(
  (file) => !fragmentFiles.has(file),
);

const newShadows = shadowSpecs.filter((s) => !(s.file in baseline.shadows));
const shadowFiles = new Set(shadowSpecs.map((s) => s.file));
const staleShadows = Object.keys(baseline.shadows).filter(
  (file) => !shadowFiles.has(file),
);

const overBudget = [];
for (const [dir, count] of [...perDir].sort()) {
  const entry = baseline.maxSpecsPerDir[dir];
  const cap = validDirEntry(entry) ? entry.cap : DEFAULT_MAX_SPECS_PER_DIR;
  if (count > cap) overBudget.push({ dir, count, cap });
}

const staleDirEntries = Object.keys(baseline.maxSpecsPerDir).filter(
  (dir) => (perDir.get(dir) ?? 0) <= DEFAULT_MAX_SPECS_PER_DIR,
);

const argv = process.argv.slice(2);
const reasonFlag = argv.indexOf('--reason');
const providedReason =
  reasonFlag >= 0 ? (argv[reasonFlag + 1] ?? '').trim() : '';

if (argv.includes('--write-baseline')) {
  const missingReason = [];
  const nextFragments = {};
  for (const f of [...fragments].sort((a, b) => a.file.localeCompare(b.file))) {
    const existing = baseline.fragments[f.file];
    const reason = nonEmptyReason(existing) ? existing : providedReason;
    if (!reason) missingReason.push('fragments: ' + f.file);
    else nextFragments[f.file] = reason;
  }
  const nextShadows = {};
  for (const s of [...shadowSpecs].sort((a, b) =>
    a.file.localeCompare(b.file),
  )) {
    const existing = baseline.shadows[s.file];
    const reason = nonEmptyReason(existing) ? existing : providedReason;
    if (!reason) missingReason.push('shadows: ' + s.file);
    else nextShadows[s.file] = reason;
  }
  const nextDirs = {};
  for (const [dir, count] of [...perDir].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    if (count <= DEFAULT_MAX_SPECS_PER_DIR) continue;
    const existing = validDirEntry(baseline.maxSpecsPerDir[dir])
      ? baseline.maxSpecsPerDir[dir]
      : null;
    if (existing && count <= existing.cap) {
      nextDirs[dir] = existing;
      continue;
    }
    const reason = providedReason || (existing && existing.reason) || '';
    if (!reason) missingReason.push('maxSpecsPerDir: ' + dir);
    else nextDirs[dir] = { cap: count, reason };
  }
  if (missingReason.length > 0) {
    console.error(
      '拒绝写入基线：新增豁免必须带理由，请通过 --reason "说明" 提供。',
    );
    for (const item of missingReason) console.error('  - ' + item);
    process.exit(1);
  }
  const next = {
    maxSpecsPerDir: nextDirs,
    fragments: nextFragments,
    shadows: nextShadows,
  };
  await writeFile(BASELINE_PATH, JSON.stringify(next, null, 2) + '\n');
  console.log(
    `已写入基线：${Object.keys(next.fragments).length} 条存量碎片、${Object.keys(next.shadows).length} 条存量影子 spec、${Object.keys(next.maxSpecsPerDir).length} 个超预算目录`,
  );
  process.exit(0);
}

console.log(`扫描测试文件：${total} 个`);
if (zeroAssertion.length > 0) {
  console.log(`\n零断言（${zeroAssertion.length}）：`);
  for (const file of zeroAssertion) console.log(`  - ${file}`);
}
if (focused.length > 0) {
  console.log(`\n聚焦用例 .only（${focused.length}）：`);
  for (const file of focused) console.log(`  - ${file}`);
}
if (skipped.length > 0) {
  console.log(`\n跳过用例 .skip/.todo/.skipIf（${skipped.length}）：`);
  for (const file of skipped) console.log(`  - ${file}`);
}
if (oversized.length > 0) {
  console.log(
    `\n超过 ${MAX_LINES} 行的 spec（${oversized.length}）——按能力域拆分，不许靠基线豁免：`,
  );
  for (const o of oversized) console.log(`  - ${o.file}（${o.lines} 行）`);
}
if (newFragments.length > 0) {
  console.log(
    `\n新增碎片 spec（${newFragments.length}）——合并进同域 spec，或写进基线并说明理由：`,
  );
  for (const f of newFragments) {
    console.log(`  - ${f.file}（${f.lines} 行 / ${f.itBlocks} 个 it）`);
  }
}
if (overBudget.length > 0) {
  console.log(`\n目录超出 spec 数量预算（${overBudget.length}）：`);
  for (const d of overBudget) {
    console.log(`  - ${d.dir}：${d.count} 个（上限 ${d.cap}）`);
  }
}
if (invalidBaseline.length > 0) {
  console.log(
    `\n基线非法或缺少理由（${invalidBaseline.length}）——每个豁免必须有非空理由：`,
  );
  for (const item of invalidBaseline) console.log(`  - ${item}`);
}
if (staleFragments.length > 0) {
  console.log(
    `\n基线过期（${staleFragments.length}）——这些文件已不再碎片，删掉对应条目：`,
  );
  for (const file of staleFragments) console.log(`  - ${file}`);
}
if (staleShadows.length > 0) {
  console.log(
    `\n影子基线过期（${staleShadows.length}）——这些文件已按能力改名/合并，删掉对应条目：`,
  );
  for (const file of staleShadows) console.log(`  - ${file}`);
}
if (staleDirEntries.length > 0) {
  console.log(
    `\n目录预算基线过期（${staleDirEntries.length}）——这些目录已不超默认预算，删掉对应条目：`,
  );
  for (const dir of staleDirEntries) console.log(`  - ${dir}`);
}
if (newShadows.length > 0) {
  console.log(
    `\n新增影子 spec（${newShadows.length}）——spec 文件名不要跟随源文件，按能力命名并合并进同域文件：`,
  );
  for (const s of newShadows) console.log(`  - ${s.file}`);
}
const hardViolations =
  zeroAssertion.length +
  focused.length +
  skipped.length +
  oversized.length +
  newFragments.length +
  overBudget.length +
  newShadows.length +
  invalidBaseline.length;
const baselineDrift =
  staleFragments.length + staleShadows.length + staleDirEntries.length;
if (hardViolations === 0 && baselineDrift === 0) {
  console.log(
    '未发现零断言、聚焦、跳过、超长、新增碎片、新增影子、基线问题或超预算目录。',
  );
}

if (argv.includes('--fail') && (hardViolations > 0 || baselineDrift > 0)) {
  process.exitCode = 1;
}
