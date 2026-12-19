import type { VTApi } from '@vt/shared';

/** Chromium Local Font Access：本机字体清单（Electron 45 支持；TS 6 DOM lib 尚未收录） */
interface LocalFontData {
  readonly family: string;
  readonly fullName: string;
  readonly postscriptName: string;
  readonly style: string;
}

declare global {
  interface Window {
    vt: VTApi;
    queryLocalFonts?: () => Promise<LocalFontData[]>;
  }
}

export {};
