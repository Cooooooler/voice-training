#!/usr/bin/env node
/**
 * 本地 SonarQube 扫描（Docker）：创建 PR 前先在这里把问题找出来修掉，避免 CI 的 SonarCloud 红。
 *
 * 做的事：
 *   1. docker compose -f docker-compose.sonar.yml up -d，等 /api/system/status 变 UP
 *   2. 用 admin 账号（仅本机 127.0.0.1，默认 admin/admin）确保项目存在，并临时签一个项目令牌
 *   3. 用 sonarsource/sonar-scanner-cli 容器在 compose 网络里扫描当前分支（复用 sonar-project.properties，
 *      读取 apps/desktop/coverage/lcov.info 与 packages/core/coverage/lcov.info）
 *   4. 报质量门结论：新代码覆盖率等条件不达标时退出码 1
 *
 * 用法：pnpm test:cov && pnpm sonar:local
 * 环境变量：SONAR_LOCAL_ADMIN / SONAR_LOCAL_ADMIN_PASSWORD（写在 .sonar-local.env，不入库；缺省 admin / admin，
 * 首次登录后 SonarQube 会强制改密，所以本机请把改后的密码写进该文件）、SONAR_LOCAL_PORT（默认 9000）
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// 本机凭据文件（不入库）：SONAR_LOCAL_ADMIN / SONAR_LOCAL_ADMIN_PASSWORD 两行 KEY=VALUE
const envFile = join(repoRoot, '.sonar-local.env');
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z_]+)=(.*)$/.exec(line.trim());
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
const port = process.env.SONAR_LOCAL_PORT || '9000';
const hostUrl = 'http://127.0.0.1:' + port;
const admin = process.env.SONAR_LOCAL_ADMIN || 'admin';
const adminPassword = process.env.SONAR_LOCAL_ADMIN_PASSWORD || 'admin';
const projectKey = 'Cooooooler_voice-training';
const composeFile = join(repoRoot, 'docker-compose.sonar.yml');
const composeProject = 'voice-training-sonar';
const composeNetwork = composeProject + '_default';

const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { stdio: 'inherit', cwd: repoRoot, ...opts });
const runQuiet = (cmd, args) =>
  execFileSync(cmd, args, { cwd: repoRoot, encoding: 'utf8' }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, init = {}) {
  const res = await fetch(hostUrl + path, {
    ...init,
    headers: {
      Authorization:
        'Basic ' + Buffer.from(admin + ':' + adminPassword).toString('base64'),
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  if (!res.ok)
    throw new Error(
      'Sonar API ' + path + ' -> ' + res.status + ' ' + text.slice(0, 200),
    );
  return text ? JSON.parse(text) : {};
}

async function waitForUp() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(hostUrl + '/api/system/status');
      const body = await res.json();
      if (body.status === 'UP') return;
    } catch {
      // 还没起监听，继续等
    }
    await sleep(3000);
  }
  throw new Error('本地 SonarQube 在 ' + hostUrl + ' 上 40 次探测内没有 UP');
}

for (const lcov of [
  'apps/desktop/coverage/lcov.info',
  'packages/core/coverage/lcov.info',
]) {
  if (!existsSync(join(repoRoot, lcov))) {
    console.error('缺少覆盖率产物 ' + lcov + '，先跑 pnpm test:cov');
    process.exit(1);
  }
}

console.log(
  '1/4 启动本地 SonarQube（docker compose -f docker-compose.sonar.yml up -d）…',
);
run('docker', ['compose', '-f', composeFile, 'up', '-d']);
await waitForUp();

console.log('2/4 确保项目与令牌…');
try {
  await api('/api/projects/create', {
    method: 'POST',
    body: new URLSearchParams({ project: projectKey, name: 'voice-training' }),
  });
} catch (error) {
  if (!String(error).includes('already exists')) throw error;
}
const tokenName = 'vt-local-sonar';
await api('/api/user_tokens/revoke', {
  method: 'POST',
  body: new URLSearchParams({ name: tokenName }),
}).catch(() => undefined);
const tokenRes = await api('/api/user_tokens/generate', {
  method: 'POST',
  body: new URLSearchParams({ name: tokenName, type: 'GLOBAL_ANALYSIS_TOKEN' }),
});
const token = tokenRes.token;

// 社区版不支持 sonar.branch.name（多分支是 Developer Edition 起的能力），本地一律扫进项目主分支；
// 新代码基线按「上一次扫描」对比，所以第一次是整体代码、之后是增量。
const branch = runQuiet('git', ['branch', '--show-current']) || 'master';
console.log(
  '3/4 扫描当前工作区（git 分支 ' + branch + '，Sonar 社区版只存单分支）…',
);
try {
  run('docker', [
    'run',
    '--rm',
    '--network',
    composeNetwork,
    '-v',
    repoRoot + '/:/usr/src',
    '-w',
    '/usr/src',
    '-e',
    'SONAR_TOKEN=' + token,
    '-e',
    'SONAR_HOST_URL=http://vt-sonarqube:9000',
    'sonarsource/sonar-scanner-cli:latest',
    '-Dsonar.projectBaseDir=/usr/src',
    '-Dsonar.qualitygate.wait=true',
    '-Dsonar.qualitygate.timeout=300',
  ]);
} finally {
  await api('/api/user_tokens/revoke', {
    method: 'POST',
    body: new URLSearchParams({ name: tokenName }),
  }).catch(() => undefined);
}

console.log('4/4 质量门…');
const gate = await api(
  '/api/qualitygates/project_status?' + new URLSearchParams({ projectKey }),
);
const status = gate.projectStatus.status;
for (const c of gate.projectStatus.conditions || []) {
  const mark =
    c.status === 'OK' ? 'ok  ' : c.status === 'ERROR' ? 'FAIL' : '—   ';
  console.log(
    mark +
      ' ' +
      c.metricKey +
      ' = ' +
      (c.actualValue ?? '—') +
      (c.status === 'ERROR'
        ? ' (要求 ' + c.comparator + ' ' + c.errorThreshold + ')'
        : ''),
  );
}
if (status !== 'OK') {
  console.error(
    '质量门未通过：查看 ' + hostUrl + '/dashboard?id=' + projectKey,
  );
  process.exit(1);
}
console.log('质量门通过。');

if (process.env.SONAR_LOCAL_KEEP !== '1') {
  console.log(
    '提示：容器仍在运行（' +
      hostUrl +
      '），不需要时 docker compose -f docker-compose.sonar.yml down。',
  );
}
