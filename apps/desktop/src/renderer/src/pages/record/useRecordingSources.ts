import { loadRecordingSources } from '@/lib/recordings';
import type { RecordingItem } from '@vt/shared';
import { useLatest, useMemoizedFn } from 'ahooks';
import { useEffect, useRef, useState } from 'react';

type SourceEntry =
  { kind: 'ready'; url: string; gen: number } | { kind: 'error'; gen: number };

export interface RecordingSources {
  /** rel → objectURL；只包含当前可见且已读取成功的录音 */
  sources: Record<string, string>;
  /** 仍在首次读取中的 rel：UI 显示「读取中…」而不是误报「无法读取」 */
  loadingRels: ReadonlySet<string>;
}

/** 可见项的 rel 指纹：相同则 effect 不重跑（items 数组每次渲染都可能是新引用） */
function relsKeyOf(items: readonly RecordingItem[]): string {
  const seen = new Set<string>();
  const rels: string[] = [];
  for (const it of items) {
    if (seen.has(it.rel)) continue;
    seen.add(it.rel);
    rels.push(it.rel);
  }
  return rels.join('\u0000');
}

/** 按当前可见录音按需读取字节并管理 objectURL：保留仍可见的地址、回收离开可见集的地址、卸载时全部回收 */
export function useRecordingSources(
  items: readonly RecordingItem[],
): RecordingSources {
  const relsKey = relsKeyOf(items);
  const itemsRef = useLatest(items);
  const generationRef = useRef(0);
  const entriesRef = useRef<Record<string, SourceEntry>>({});
  const [entries, setEntries] = useState<Record<string, SourceEntry>>({});
  const apply = useMemoizedFn((next: Record<string, SourceEntry>): void => {
    entriesRef.current = next;
    setEntries(next);
  });

  // 卸载时回收全部 objectURL；generation 递增让 StrictMode 重新挂载的 effect
  // 不会复用已撤销的 blob 地址。
  useEffect(
    () => () => {
      generationRef.current += 1;
      for (const entry of Object.values(entriesRef.current)) {
        if (entry.kind === 'ready') URL.revokeObjectURL(entry.url);
      }
    },
    [],
  );

  useEffect(() => {
    const gen = generationRef.current;
    const rels = relsKey === '' ? [] : relsKey.split('\u0000');
    const prev = entriesRef.current;
    const kept: Record<string, SourceEntry> = {};
    for (const rel of rels) {
      const entry = prev[rel];
      if (entry && entry.gen === gen) kept[rel] = entry;
    }
    let changed = Object.keys(prev).length !== Object.keys(kept).length;
    for (const [rel, entry] of Object.entries(prev)) {
      if (!(rel in kept) && entry.gen === gen && entry.kind === 'ready') {
        URL.revokeObjectURL(entry.url);
        changed = true;
      }
    }
    if (changed) apply(kept);

    const byRel = new Map(itemsRef.current.map((it) => [it.rel, it]));
    const missing = rels
      .map((rel) => byRel.get(rel))
      .filter(
        (it): it is RecordingItem => it !== undefined && !(it.rel in kept),
      );
    if (missing.length === 0) return;

    let cancelled = false;
    void loadRecordingSources(missing).then(
      (result) => {
        if (cancelled) {
          for (const url of Object.values(result)) URL.revokeObjectURL(url);
          return;
        }
        const next = { ...entriesRef.current };
        for (const it of missing) {
          const url = result[it.rel];
          next[it.rel] = url
            ? { kind: 'ready', url, gen }
            : { kind: 'error', gen };
        }
        apply(next);
      },
      () => {
        if (cancelled) return;
        const next = { ...entriesRef.current };
        for (const it of missing) {
          if (!(it.rel in next)) next[it.rel] = { kind: 'error', gen };
        }
        apply(next);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [relsKey, apply, itemsRef]);

  const sources: Record<string, string> = {};
  const loadingRels = new Set<string>();
  if (relsKey !== '') {
    for (const rel of relsKey.split('\u0000')) {
      const entry = entries[rel];
      if (entry?.kind === 'ready') sources[rel] = entry.url;
      else if (!entry) loadingRels.add(rel);
    }
  }
  return { sources, loadingRels };
}
