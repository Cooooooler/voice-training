import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader } from '@/components/ui/empty';
import { AssessmentHistoryTable } from '@/pages/assess/AssessmentHistoryTable';
import { BaselineAssessmentCard } from '@/pages/assess/BaselineAssessmentCard';
import { useRecordingPlayer } from '@/pages/record/RecordingPlayer';
import type {
  BaselineAssessment,
  RecordingItem,
  ReviewAssessment,
} from '@vt/shared';
import { useEffect, useState, type ReactNode } from 'react';

export interface AssessmentHistorySectionProps {
  /** 基线（kind === 'baseline'），新的在前 */
  baselines: BaselineAssessment[];
  /** 复评（kind === 'review'），新的在前 */
  reviews: ReviewAssessment[];
}

/**
 * 评估历史区：基线卡片在上、复评历史在下。
 * objectURL 生命周期与单个 player 在这里统一持有，基线/复评共用一条 <audio>。
 */
export function AssessmentHistorySection({
  baselines,
  reviews,
}: Readonly<AssessmentHistorySectionProps>): ReactNode {
  const all = [...baselines, ...reviews];
  const [sources, setSources] = useState<Record<string, string>>({});
  // 记录「已读完哪一组录音」，与当前 relsKey 对上才算可试听（避免旧 URL 已回收却被点）
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const items = all.map<RecordingItem>((a) => ({
    rel: a.recording,
    round: '',
    week: '',
    size: 0,
    mtime: 0,
  }));
  // 每次渲染都是新数组；用录音路径拼出的键做依赖，避免对象引用抖动反复重读
  const relsKey = all.map((a) => a.recording).join('\n');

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
  const ready = loadedKey === relsKey;
  const isAvailable = (rel: string): boolean => ready && Boolean(sources[rel]);

  return (
    <div className="flex flex-col gap-4">
      {baselines.length > 0 ? (
        <BaselineAssessmentCard
          items={baselines}
          player={player}
          isAvailable={isAvailable}
        />
      ) : null}
      {reviews.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="vt-display text-[calc(16px*var(--vt-font-scale,1))]">
              复评历史
            </CardTitle>
          </CardHeader>
          <CardContent>
            <AssessmentHistoryTable
              history={reviews}
              player={player}
              isAvailable={isAvailable}
            />
          </CardContent>
        </Card>
      ) : null}
      {reviews.length === 0 && baselines.length === 0 ? (
        <Card>
          <CardContent>
            <Empty className="border-0 p-0 md:p-0">
              <EmptyHeader>
                <EmptyDescription className="text-[calc(13px*var(--vt-font-scale,1))]">
                  还没有评估记录。
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        </Card>
      ) : null}
      {/* 纯音频试听、无视频画面；S4084 误报，NOSONAR 须与元素首行同行 */}
      {/* prettier-ignore */}
      <audio // NOSONAR: 纯音频试听，无视频画面，字幕轨不适用
        ref={player.audioRef}
        preload="none"
        className="hidden"
      />
    </div>
  );
}
