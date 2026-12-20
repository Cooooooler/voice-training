#!/usr/bin/env node
/**
 * 把 SonarCloud 的 TypeScript 品质配置与质量门同步到本地 SonarQube（Docker）。
 *
 * 背景：本地社区版项目默认绑定的 TS 配置是内置 `Sonar way core`（199 条规则），
 * 比 SonarCloud 的 `Sonar way comprehensive` 少很多规则，导致本地扫不出 Cloud 能发现的问题。
 * 质量门也不一样：本地默认门禁有 `new_violations > 0`，Cloud 的 `Sonar way` 看三个 new rating。
 * 这个脚本做两件事，让本地扫描尽量贴近线上：
 *   1. 导出 Cloud 的 TS 品质配置 → 改名为 `VoiceTraining Cloud TS` → 导入本地并绑定到项目；
 *   2. 按 Cloud 项目的质量门条件（metric / op / error）在本地建立 `VoiceTraining Cloud` 门并绑定。
 *
 * 仍然对不齐的部分（见 docs/testing.md / AGENTS.md §7）：
 *   - 社区版没有多分支与 PR 模式，「新代码」基线只能是上一次扫描（PREVIOUS_VERSION）；
 *   - 本地社区版规则库可能比 Cloud 少若干新规则（导入时 ruleFailures / 缺失规则）；
 *   - PR 装饰、评审上下文（Copilot）只有 Cloud 有。
 *
 * 用法：pnpm sonar:sync（先确保本地 SonarQube 已启动：pnpm sonar:local 会启动它）
 * 凭据优先级：环境变量 SONARQUBE_TOKEN / SONARQUBE_ORG → ~/.dsh/dsh-mcp-tools/state.json 里的 sonarqube server；
 *            本地 admin 凭据仍从 .sonar-local.env 读取（与 sonar-local.mjs 相同）。
 */
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function loadEnvFile(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const localEnv = loadEnvFile(join(repoRoot, '.sonar-local.env'));
const port =
  process.env.SONAR_LOCAL_PORT || localEnv.SONAR_LOCAL_PORT || '9000';
const localUrl = 'http://127.0.0.1:' + port;
const localAdmin =
  process.env.SONAR_LOCAL_ADMIN || localEnv.SONAR_LOCAL_ADMIN || 'admin';
const localPassword =
  process.env.SONAR_LOCAL_ADMIN_PASSWORD ||
  localEnv.SONAR_LOCAL_ADMIN_PASSWORD ||
  'admin';
const localAuth =
  'Basic ' + Buffer.from(localAdmin + ':' + localPassword).toString('base64');
const projectKey = 'Cooooooler_voice-training';

function cloudCredentials() {
  if (process.env.SONARQUBE_TOKEN) {
    return {
      token: process.env.SONARQUBE_TOKEN,
      org: process.env.SONARQUBE_ORG || 'cooooooler',
    };
  }
  const stateFile = join(homedir(), '.dsh', 'dsh-mcp-tools', 'state.json');
  if (existsSync(stateFile)) {
    const state = JSON.parse(readFileSync(stateFile, 'utf8'));
    const find = (x) => {
      if (Array.isArray(x)) {
        for (const v of x) {
          const r = find(v);
          if (r) return r;
        }
      } else if (x && typeof x === 'object') {
        if (x.name === 'sonarqube' && x.env && x.env.SONARQUBE_TOKEN) return x;
        for (const v of Object.values(x)) {
          const r = find(v);
          if (r) return r;
        }
      }
      return null;
    };
    const server = find(state);
    if (server) {
      return {
        token: server.env.SONARQUBE_TOKEN,
        org: server.env.SONARQUBE_ORG || 'cooooooler',
      };
    }
  }
  throw new Error(
    '缺少 SonarCloud 凭据：请设置环境变量 SONARQUBE_TOKEN / SONARQUBE_ORG，或在 DSH 里配置 sonarqube MCP 服务器',
  );
}

async function localApi(path, init = {}) {
  const res = await fetch(localUrl + path, {
    ...init,
    headers: { Authorization: localAuth, ...(init.headers || {}) },
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(
      '本地 Sonar API ' + path + ' -> ' + res.status + ' ' + text.slice(0, 200),
    );
  }
  return text ? JSON.parse(text) : {};
}

const cloud = cloudCredentials();
const cloudHeaders = { Authorization: 'Bearer ' + cloud.token };

async function cloudApi(path) {
  const res = await fetch('https://sonarcloud.io' + path, {
    headers: cloudHeaders,
  });
  if (!res.ok) {
    throw new Error(
      'SonarCloud API ' +
        path +
        ' -> ' +
        res.status +
        ' ' +
        (await res.text()).slice(0, 200),
    );
  }
  return res;
}

const LOCAL_TS_PROFILE = 'VoiceTraining Cloud TS';
const LOCAL_GATE = 'VoiceTraining Cloud';

// 1. 导出 Cloud 的 TS 品质配置 → 改名 → 导入本地并绑定
console.log('1/3 同步 TypeScript 品质配置（Cloud → 本地）…');
const cloudProfiles = await (
  await cloudApi(
    '/api/qualityprofiles/search?organization=' +
      cloud.org +
      '&project=' +
      projectKey,
  )
).json();
const cloudTs = (cloudProfiles.profiles || []).find((p) => p.language === 'ts');
if (!cloudTs) throw new Error('在 SonarCloud 上找不到项目的 TS 品质配置');
const exported = await (
  await cloudApi(
    '/api/qualityprofiles/export?organization=' +
      cloud.org +
      '&language=ts&qualityProfile=' +
      encodeURIComponent(cloudTs.name),
  )
).text();
const xml = exported.replace(
  '<name>' + cloudTs.name + '</name>',
  '<name>' + LOCAL_TS_PROFILE + '</name>',
);
if (!xml.includes('<name>' + LOCAL_TS_PROFILE + '</name>')) {
  throw new Error('导出 XML 里没有找到品质配置名称');
}
const form = new FormData();
form.append(
  'backup',
  new Blob([xml], { type: 'application/xml' }),
  'vt-cloud-ts-profile.xml',
);
const restoreRes = await fetch(localUrl + '/api/qualityprofiles/restore', {
  method: 'POST',
  headers: { Authorization: localAuth },
  body: form,
});
const restoreText = await restoreRes.text();
if (!restoreRes.ok) {
  // 已存在同名配置时，社区版返回 400；继续绑定即可
  if (!/already exists/i.test(restoreText)) {
    throw new Error(
      '导入品质配置失败: ' +
        restoreRes.status +
        ' ' +
        restoreText.slice(0, 200),
    );
  }
  console.log('   同名配置已存在，跳过导入');
} else {
  console.log('   ' + restoreText.slice(0, 160));
}
await localApi('/api/qualityprofiles/add_project', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({
    project: projectKey,
    language: 'ts',
    qualityProfile: LOCAL_TS_PROFILE,
  }),
});

// 2. 按 Cloud 门禁条件在本地建立/更新同名门禁
console.log('2/3 同步质量门条件（Cloud ' + '→ 本地）…');
const gateRef = await (
  await cloudApi(
    '/api/qualitygates/get_by_project?organization=' +
      cloud.org +
      '&project=' +
      projectKey,
  )
).json();
const cloudGate = await (
  await cloudApi(
    '/api/qualitygates/show?organization=' +
      cloud.org +
      '&name=' +
      encodeURIComponent(gateRef.qualityGate.name),
  )
).json();
const want = (cloudGate.conditions || []).map((c) => ({
  metric: c.metric,
  op: c.op,
  error: String(c.error),
}));
async function showLocalGate() {
  return localApi(
    '/api/qualitygates/show?name=' + encodeURIComponent(LOCAL_GATE),
  );
}
let localGate;
try {
  localGate = await showLocalGate();
} catch {
  await localApi('/api/qualitygates/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ name: LOCAL_GATE }),
  });
  localGate = await showLocalGate();
}
const wantKey = new Set(want.map((c) => c.metric + ' ' + c.op + ' ' + c.error));
for (const c of localGate.conditions || []) {
  if (!wantKey.has(c.metric + ' ' + c.op + ' ' + c.error)) {
    await localApi('/api/qualitygates/delete_condition', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ id: c.id }),
    });
  }
}
const have = new Set(
  (localGate.conditions || [])
    .filter((c) => wantKey.has(c.metric + ' ' + c.op + ' ' + c.error))
    .map((c) => c.metric),
);
for (const c of want) {
  if (have.has(c.metric)) continue;
  await localApi('/api/qualitygates/create_condition', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      gateName: LOCAL_GATE,
      metric: c.metric,
      op: c.op,
      error: c.error,
    }),
  });
}
await localApi('/api/qualitygates/select', {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ projectKey, gateName: LOCAL_GATE }),
});

// 3. 汇报绑定结果
console.log('3/3 核对绑定结果…');
const bound = await localApi(
  '/api/qualityprofiles/search?project=' + projectKey,
);
const ts = (bound.profiles || []).find((p) => p.language === 'ts');
console.log(
  '   本地 TS 配置: ' + ts.name + '（' + ts.activeRuleCount + ' 条生效规则）',
);
const gateStatus = await localApi(
  '/api/qualitygates/project_status?projectKey=' + projectKey,
);
console.log('   本地门禁: ' + gateStatus.projectStatus.status);
for (const c of gateStatus.projectStatus.conditions || []) {
  console.log(
    '   ' +
      (c.status === 'OK' ? 'ok  ' : 'FAIL') +
      ' ' +
      c.metricKey +
      ' = ' +
      (c.actualValue ?? '—'),
  );
}
console.log(
  '完成。社区版没有多分支/PR 模式，「新代码」基线为上一次扫描；规则库也可能比 Cloud 少若干条。',
);
