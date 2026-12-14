import type { VTApi } from '@vt/shared';

declare global {
  interface Window {
    vt: VTApi;
  }
}

export {};
