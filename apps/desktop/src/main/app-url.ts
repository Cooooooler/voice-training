import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

/** 构建产物里的渲染入口：out/main → out/renderer/index.html */
function builtEntryUrl(): string {
  return pathToFileURL(join(__dirname, '../renderer/index.html')).toString();
}

/** 渲染进程唯一入口 URL（不含 hash 路由）：开发期是 dev server，其余是 file:// 产物 */
export function rendererEntryUrl(): string {
  return process.env['ELECTRON_RENDERER_URL'] ?? builtEntryUrl();
}

/**
 * 是否指向应用自己的渲染入口。逐段比对协议 / 主机 / 路径名，不用 startsWith：
 * 像 `index.html.evil/...` 这样仅前缀相同的地址会被 startsWith 放过。
 * 导航与 IPC 发送方校验共用这一份判断。
 */
export function isTrustedRendererUrl(raw: unknown): boolean {
  if (typeof raw !== 'string' || raw.length === 0) return false;
  let actual: URL;
  let expected: URL;
  try {
    actual = new URL(raw);
    expected = new URL(rendererEntryUrl());
  } catch {
    return false;
  }
  if (actual.protocol !== expected.protocol) return false;
  if (actual.protocol === 'file:') {
    return (
      actual.host === expected.host &&
      actual.pathname.toLowerCase() === expected.pathname.toLowerCase()
    );
  }
  return (
    actual.origin === expected.origin &&
    actual.pathname === expected.pathname &&
    actual.search === expected.search
  );
}
