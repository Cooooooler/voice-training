import type {
  CourseRecordingItem,
  RecordingAiAnalysis,
  RecordingItem,
  Res,
  VTApi,
  VTState,
} from '@vt/shared';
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
    saveBaseline: (input) =>
      ipcRenderer.invoke('rec:saveBaseline', input) as Promise<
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
    aiList: () =>
      ipcRenderer.invoke('rec:aiList') as Promise<
        Res<{ items: RecordingAiAnalysis[] }>
      >,
    aiSave: (input) =>
      ipcRenderer.invoke('rec:aiSave', input) as Promise<
        Res<{ analyzedAt: number }>
      >,
    courseList: () =>
      ipcRenderer.invoke('rec:courseList') as Promise<
        Res<{ items: CourseRecordingItem[] }>
      >,
    courseSave: (input) =>
      ipcRenderer.invoke('rec:courseSave', input) as Promise<
        Res<{ rel: string; bytes: number }>
      >,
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
    minimize: () => ipcRenderer.invoke('window:minimize') as Promise<Res>,
    toggleMaximize: () =>
      ipcRenderer.invoke('window:toggle-maximize') as Promise<Res>,
    close: () => ipcRenderer.invoke('window:close') as Promise<Res>,
    isMaximized: () =>
      ipcRenderer.invoke('window:is-maximized') as Promise<
        Res<{ maximized: boolean }>
      >,
    onMaximizedChange: (listener) => {
      const handler = (_event: unknown, maximized: unknown): void => {
        listener(Boolean(maximized));
      };
      ipcRenderer.on('window:maximized-changed', handler);
      return () => {
        ipcRenderer.removeListener('window:maximized-changed', handler);
      };
    },
  },
  notify: {
    aiDone: (input) =>
      ipcRenderer.invoke('app:notify-ai-done', input) as Promise<Res>,
  },
};

contextBridge.exposeInMainWorld('vt', api);
