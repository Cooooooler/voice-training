import type { RecordingItem } from '@vt/shared';
import { app } from 'electron';
import type { Dirent } from 'node:fs';
import { existsSync, promises as fsp } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';

export interface StoragePaths {
  root: string;
  dataDir: string;
  recDir: string;
  stateFile: string;
  backupFile: string;
}

export function dataRoot(): string {
  // 判空与使用必须是同一个值：只用 trim() 判空、却把原值交给 resolve，
  // 会让 " C:\\x"（前导空格）在 win32 上被当成相对路径拼到 cwd 上，数据写到意想不到的地方。
  const override = process.env.VT_DATA_ROOT?.trim();
  // 用户数据根：应用目录在打包后位于只读的 app.asar 内，开发时又是仓库根（会被 git 忽略清单跳过），
  // 都不是数据的正确落点。VT_DATA_ROOT 仍是最高优先（单测与临时目录用）。
  return override ? resolve(override) : app.getPath('userData');
}

/**
 * 迁移来源候选根，按优先级排列：第一个真的存着 data/state.json 的那个才是老根。
 *
 * 1. `app.getAppPath()`——打包后是 asar 里的旧位置，开发时是 apps/desktop；
 * 2. 它的上两级——重构前是单包仓库，appPath 就是仓库根，那批老数据现在落在 apps/desktop 之外；
 *    打包后这个位置在 asar 外、通常不存在，existsSync 自然跳过。
 */
export function legacyDataRoots(): string[] {
  const appPath = app.getAppPath();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const candidate of [appPath, resolve(appPath, '../..')]) {
    const root = resolve(candidate);
    // win32 路径大小写不敏感，去重要折叠大小写再比
    const key = process.platform === 'win32' ? root.toLowerCase() : root;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(root);
  }
  return out;
}

/** 候选根里第一个真的存着 data/state.json 的那个；一个都没有就返回 null */
function pickLegacyRoot(targetDataDir: string): string | null {
  for (const root of legacyDataRoots()) {
    const dataDir = join(root, 'data');
    // 候选根与目标重合时跳过：不能从自己搬给自己
    if (resolve(dataDir) === resolve(targetDataDir)) continue;
    if (existsSync(join(dataDir, 'state.json'))) return root;
  }
  return null;
}

export function paths(): StoragePaths {
  const root = dataRoot();
  const dataDir = join(root, 'data');
  const recDir = join(root, 'recordings');
  return {
    root,
    dataDir,
    recDir,
    stateFile: join(dataDir, 'state.json'),
    backupFile: join(dataDir, 'state.backup.json'),
  };
}

export async function ensureDirs(): Promise<void> {
  const p = paths();
  await fsp.mkdir(p.dataDir, { recursive: true });
  await fsp.mkdir(p.recDir, { recursive: true });
  // 上一次进程在 tmp+rename 之间被杀会留下孤儿文件，启动时清掉
  await fsp.rm(p.stateFile + '.tmp', { force: true }).catch(() => undefined);
}

function safeName(name: string): string {
  return (
    String(name)
      // 控制字符是故意要剥掉的目标，不是误写
      // eslint-disable-next-line no-control-regex
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
      .replace(/\.\.+/g, '_')
      .trim()
      .slice(0, 120) || 'recording'
  );
}

async function atomicWrite(file: string, text: string): Promise<void> {
  const tmp = file + '.tmp';
  await fsp.writeFile(tmp, text, 'utf8');
  await fsp.rename(tmp, file);
}

/** 拷一个文件并在目标处原子落地：目标要么不存在、要么就是完整文件 */
async function copyFileAtomic(from: string, to: string): Promise<void> {
  const tmp = to + '.tmp';
  try {
    await fsp.copyFile(from, tmp);
    await fsp.rename(tmp, to);
  } catch (e) {
    await fsp.rm(tmp, { force: true }).catch(() => undefined);
    throw e;
  }
}

/** 递归拷一棵目录树，保留层级与文件名；单条失败只 warn，返回成功条数 */
async function copyTree(from: string, to: string): Promise<number> {
  try {
    await fsp.mkdir(to, { recursive: true });
    const entries = await fsp.readdir(from, { withFileTypes: true });
    let copied = 0;
    for (const entry of entries) {
      const src = join(from, entry.name);
      const dest = join(to, entry.name);
      if (entry.isDirectory()) {
        copied += await copyTree(src, dest);
      } else if (entry.isFile()) {
        try {
          await copyFileAtomic(src, dest);
          copied += 1;
        } catch (e) {
          console.warn('[storage] 迁移文件失败：' + src, e);
        }
      }
      // 符号链接等一律不搬，免得把 recordings 之外的路径带进来
    }
    return copied;
  } catch (e) {
    console.warn('[storage] 迁移目录失败：' + from, e);
    return 0;
  }
}

export interface MigrationResult {
  migrated: boolean;
  copied: number;
}

/**
 * 把老根里的数据一次性搬到新根（userData）。老根由 `legacyDataRoots()` 按优先级挑。
 *
 * - 触发：某个候选根有 data/state.json，而新根没有；
 * - copy 不 move：老数据原地保留，删不删由用户决定；
 * - 幂等：新根已有 state.json 直接跳过，所以重复启动不会重复拷；
 * - 不阻塞启动：任一文件失败只 console.warn 并继续；state.json 最后才落地（tmp+rename），
 *   它是「已迁移」的标记，半截文件永远不会被当成迁移完成。
 */
export async function migrateLegacyData(): Promise<MigrationResult> {
  const done: MigrationResult = { migrated: false, copied: 0 };
  // VT_DATA_ROOT 生效时来源与目标都由调用方指定，迁移只会污染测试隔离
  if (process.env.VT_DATA_ROOT?.trim()) return done;

  const target = paths();
  // 幂等：新根已有 state.json 就直接跳过，连候选根都不用扫
  if (existsSync(target.stateFile)) return done;
  const legacyRoot = pickLegacyRoot(target.dataDir);
  if (!legacyRoot) return done;
  const legacyData = join(legacyRoot, 'data');
  const legacyState = join(legacyData, 'state.json');

  try {
    // 迁移先于 ensureDirs 跑，目标目录得自己建
    await fsp.mkdir(target.dataDir, { recursive: true });
    await fsp.mkdir(target.recDir, { recursive: true });
  } catch (e) {
    console.warn('[storage] 迁移失败：无法创建数据目录：' + target.root, e);
    return done;
  }

  const legacyRec = join(legacyRoot, 'recordings');
  if (existsSync(legacyRec)) {
    done.copied += await copyTree(legacyRec, target.recDir);
  }

  const legacyBackup = join(legacyData, 'state.backup.json');
  if (existsSync(legacyBackup)) {
    try {
      await copyFileAtomic(legacyBackup, target.backupFile);
      done.copied += 1;
    } catch (e) {
      console.warn('[storage] 迁移 state.backup.json 失败：' + legacyBackup, e);
    }
  }

  try {
    await copyFileAtomic(legacyState, target.stateFile);
    done.copied += 1;
    done.migrated = true;
  } catch (e) {
    // state.json 没落地就不算迁移：下次启动会整轮重试（重复拷是安全的）
    console.warn('[storage] 迁移 state.json 失败：' + legacyState, e);
  }
  return done;
}

export async function readState(): Promise<string | null> {
  try {
    return await fsp.readFile(paths().stateFile, 'utf8');
  } catch {
    return null;
  }
}

let saveQueue: Promise<unknown> = Promise.resolve();

/** 串行化保存：并发调用会抢同一个 .tmp，导致 rename 失败或丢内容 */
export function writeState(text: string): Promise<{ savedAt: number }> {
  const run = async (): Promise<{ savedAt: number }> => {
    const p = paths();
    // 落盘前先拒绝非法载荷：语法非法要抛，语法合法但不是对象（如 "abc" / 123）同样要抛，
    // 否则 readState 侧拿到的是一个永远解析不出 State 的字符串。
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('invalid state payload');
    }
    await fsp.mkdir(p.dataDir, { recursive: true });
    if (existsSync(p.stateFile)) await fsp.copyFile(p.stateFile, p.backupFile);
    await atomicWrite(p.stateFile, text);
    return { savedAt: Date.now() };
  };
  const next = saveQueue.then(run, run);
  saveQueue = next.catch(() => undefined);
  return next;
}

/**
 * 读一个周目录；读不出来（被删、被锁、根本不是目录）就返回空数组。
 * 单独抽出来是为了能用「指向文件/不存在路径」确定性地测这个容错分支。
 */
export async function readWeekDir(dir: string): Promise<Dirent[]> {
  try {
    return await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

export async function listRecordings(): Promise<RecordingItem[]> {
  const out: RecordingItem[] = [];
  const { recDir } = paths();
  let dirs;
  try {
    dirs = await fsp.readdir(recDir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const d of dirs) {
    if (!d.isDirectory()) continue;
    const sub = join(recDir, d.name);
    // 周目录可能在列举期间被删或不可读（用户手动清理、杀毒软件锁文件）。
    // 跳过坏掉的那一条，不要让整次列举 reject —— 界面上少一条录音远好过整个列表打不开。
    const files = await readWeekDir(sub);
    if (!files.length) continue;
    for (const f of files) {
      if (!f.isFile()) continue;
      try {
        const st = await fsp.stat(join(sub, f.name));
        out.push({
          rel: d.name + '/' + f.name,
          week: d.name,
          size: st.size,
          mtime: st.mtimeMs,
        });
      } catch {
        continue;
      }
    }
  }
  out.sort((a, b) => b.mtime - a.mtime);
  return out;
}

export async function saveRecording(
  week: string,
  name: string,
  data: Uint8Array,
): Promise<{ rel: string; bytes: number }> {
  if (!data.length) throw new Error('empty body');
  const { recDir } = paths();
  const w = safeName(week);
  const file = safeName(name) + '.webm';
  const dir = join(recDir, w);
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(join(dir, file), data);
  return { rel: w + '/' + file, bytes: data.length };
}

/**
 * 录音读写路径的唯一入口：把 '周目录/文件名' 拆成两段，逐段校验后自己拼。
 *
 * 不用「resolve 之后比较前缀」的做法：那是**后置**检查，静态污点分析不认
 * （SonarCloud 的 tssecurity:S2083 会把 unlink/readFile 的参数直接判成 Path Traversal，
 * BLOCKER）。改成把输入拆成两段、每段先过 basename 掐掉目录成分，再用 safeName 的
 * 反向校验确认没有「会被清洗」的残留字符——任一段对不上就是坏路径。
 *
 * 语义上比原来更严：只接受恰好两段的相对路径（saveRecording 产出的形状），
 * 绝对路径、多余层级、上跳、控制字符一律 bad path。
 */
function recordingPath(rel: string): string {
  const parts = String(rel)
    .split(/[\\/]+/)
    .filter((p) => p.length > 0);
  if (parts.length !== 2) throw new Error('bad path');
  const [week, file] = parts;
  // basename 掐掉目录成分；对不上说明这一段本身带路径结构
  if (basename(week) !== week || basename(file) !== file)
    throw new Error('bad path');
  // safeName 是写入侧的白名单清洗；反向校验对不上说明这段带着要清理的字符
  if (safeName(week) !== week || safeName(file) !== file)
    throw new Error('bad path');
  return join(paths().recDir, week, file);
}

export async function removeRecording(rel: string): Promise<void> {
  await fsp.unlink(recordingPath(rel));
}

export async function readRecording(rel: string): Promise<Uint8Array | null> {
  const full = recordingPath(rel);
  try {
    const buf = await fsp.readFile(full);
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}

export function mimeOf(rel: string): string {
  const ext = extname(rel).toLowerCase();
  if (ext === '.webm') return 'audio/webm';
  if (ext === '.ogg') return 'audio/ogg';
  if (ext === '.wav') return 'audio/wav';
  if (ext === '.m4a') return 'audio/mp4';
  if (ext === '.mp3') return 'audio/mpeg';
  return 'application/octet-stream';
}
