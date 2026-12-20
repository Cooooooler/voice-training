import type { RecordingItem, Res, VTApi, VTState } from '@vt/shared';
import { contextBridge, ipcRenderer } from 'electron';

const api: VTApi = {
  info: () =>
    ipcRenderer.invoke('app:info') as Promise<
      Res<{ root: string; version: string }>
    >,
  state: {
    load: () =>
      ipcRenderer.invoke('state:load') as Promise<
        Res<{ state: VTState | null }>
      >,
    save: (state: VTState) =>
      ipcRenderer.invoke('state:save', state) as Promise<
        Res<{ savedAt: number }>
      >,
  },
  rec: {
    list: () =>
      ipcRenderer.invoke('rec:list') as Promise<
        Res<{ items: RecordingItem[] }>
      >,
    save: (input) =>
      ipcRenderer.invoke('rec:save', input) as Promise<
        Res<{ rel: string; bytes: number }>
      >,
    remove: (rel: string) =>
      ipcRenderer.invoke('rec:remove', rel) as Promise<Res>,
    commit: (rel: string) =>
      ipcRenderer.invoke('rec:commit', rel) as Promise<Res>,
    discard: (rel: string) =>
      ipcRenderer.invoke('rec:discard', rel) as Promise<Res>,
    sweep: (used: string[]) =>
      ipcRenderer.invoke('rec:sweep', used) as Promise<
        Res<{ removed: number; committed: number }>
      >,
    read: (rel: string) =>
      ipcRenderer.invoke('rec:read', rel) as Promise<
        Res<{ data: Uint8Array; mime: string }>
      >,
    openFolder: () =>
      ipcRenderer.invoke('rec:openFolder') as Promise<Res<{ dir: string }>>,
  },
  data: {
    openFolder: () =>
      ipcRenderer.invoke('data:openFolder') as Promise<Res<{ dir: string }>>,
    exportJson: (text: string, suggestedName: string) =>
      ipcRenderer.invoke('data:export', text, suggestedName) as Promise<
        Res<{ path: string }>
      >,
    resetAll: () => ipcRenderer.invoke('data:reset') as Promise<Res>,
  },
  window: {
    setTitleBarTheme: (mode) =>
      ipcRenderer.invoke('window:titlebar-theme', mode) as Promise<Res>,
  },
};

contextBridge.exposeInMainWorld('vt', api);
