import type { RecordingItem } from '@vt/shared';

/**
 * 把录音列表读成 rel → objectURL 的表。
 * 各条互不依赖，所以并发读（串行等于把「IPC 往返 × 条数」叠到打开页面的时间上）；
 * 单条读失败就跳过它，其余照常可听。
 */
export async function loadRecordingSources(
  items: RecordingItem[],
): Promise<Record<string, string>> {
  const reads = await Promise.all(
    items.map(async (it) => {
      const r = await window.vt.rec.read(it.rel);
      if (!r.ok) return null;
      const url = URL.createObjectURL(
        new Blob([new Uint8Array(r.data)], { type: r.mime }),
      );
      return [it.rel, url] as const;
    }),
  );
  const out: Record<string, string> = {};
  for (const pair of reads) {
    if (pair) out[pair[0]] = pair[1];
  }
  return out;
}
