import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  RecordingPlayerCell,
  RecordingSeekSlider,
  recordingProgressStyle,
  useRecordingPlayer,
  useRecordingSeekHandlers,
  type RecordingPlayerController,
} from '@/pages/record/RecordingPlayer';
import { DIMS } from '@vt/core';
import type { Assessment, RecordingItem } from '@vt/shared';
import dayjs from 'dayjs';
import { useEffect, useState, type ReactNode } from 'react';

export interface AssessmentHistoryTableProps {
  /** 新的在前 */
  history: Assessment[];
}

interface RowProps {
  a: Assessment;
  player: RecordingPlayerController;
  available: boolean;
}

function Row({ a, player, available }: Readonly<RowProps>): ReactNode {
  const rel = a.recording;
  const active = player.state.rel === rel;
  const seek = useRecordingSeekHandlers(rel, player);
  return (
    <TableRow
      style={active ? recordingProgressStyle(player.state) : undefined}
      {...(active ? seek : {})}
    >
      <TableCell className="vt-num text-[calc(13px*var(--vt-font-scale,1))]">
        {dayjs(a.at).format('YYYY-MM-DD HH:mm')}
      </TableCell>
      <TableCell className="text-[calc(13px*var(--vt-font-scale,1))]">
        {'第 ' + a.weekIndex + ' 周'}
      </TableCell>
      <TableCell className="vt-num text-[calc(13px*var(--vt-font-scale,1))]">
        {a.f0 ? a.f0 + ' Hz' : '—'}
      </TableCell>
      <TableCell className="text-[calc(13px*var(--vt-font-scale,1))] whitespace-normal">
        {DIMS.map((d) => d.label + ' ' + a.self[d.key]).join(' · ')}
      </TableCell>
      <TableCell className="text-[calc(13px*var(--vt-font-scale,1))] whitespace-normal">
        {a.note || '—'}
      </TableCell>
      <TableCell>
        <RecordingPlayerCell rel={rel} player={player} available={available} />
        {active ? <RecordingSeekSlider rel={rel} player={player} /> : null}
      </TableCell>
    </TableRow>
  );
}

/** 复评历史：一次只播一条（与录音库同一套 player/底边拖动/进度样式） */
export function AssessmentHistoryTable({
  history,
}: Readonly<AssessmentHistoryTableProps>): ReactNode {
  const [sources, setSources] = useState<Record<string, string>>({});
  // 记录「已读完哪一组录音」，与当前 relsKey 对上才算可试听（避免旧 URL 已回收却被点）
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const items = history.map<RecordingItem>((a) => ({
    rel: a.recording,
    week: '',
    size: 0,
    mtime: 0,
  }));
  // 每次渲染 history 都是新数组；用录音路径拼出的键做依赖，避免对象引用抖动反复重读
  const relsKey = history.map((a) => a.recording).join('\n');

  useEffect(() => {
    let alive = true;
    const created: string[] = [];
    void (async () => {
      const rels = Array.from(new Set(relsKey.split('\n').filter(Boolean)));
      const reads = await Promise.all(
        rels.map(async (rel) => {
          const res = await window.vt.rec.read(rel);
          if (!res.ok) return null;
          const url = URL.createObjectURL(
            new Blob([new Uint8Array(res.data)], { type: res.mime }),
          );
          created.push(url);
          return [rel, url] as const;
        }),
      );
      if (!alive) {
        created.forEach((url) => URL.revokeObjectURL(url));
        return;
      }
      const next: Record<string, string> = {};
      for (const pair of reads) {
        if (pair) next[pair[0]] = pair[1];
      }
      setSources(next);
      setLoadedKey(relsKey);
    })();
    return () => {
      alive = false;
      created.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [relsKey]);

  const player = useRecordingPlayer(items, sources);

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            时间
          </TableHead>
          <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            周次
          </TableHead>
          <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            音高（F0）
          </TableHead>
          <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            自评（五项）
          </TableHead>
          <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            备注
          </TableHead>
          <TableHead className="text-[calc(12px*var(--vt-font-scale,1))] text-muted-foreground">
            试听
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {history.map((a) => (
          <Row
            key={a.at}
            a={a}
            player={player}
            available={loadedKey === relsKey && Boolean(sources[a.recording])}
          />
        ))}
      </TableBody>
      {/* 纯音频试听、无视频画面；S4084 误报，NOSONAR 须与元素首行同行 */}
      {/* prettier-ignore */}
      <audio // NOSONAR: 纯音频试听，无视频画面，字幕轨不适用
        ref={player.audioRef}
        preload="none"
        className="hidden"
      />
    </Table>
  );
}
