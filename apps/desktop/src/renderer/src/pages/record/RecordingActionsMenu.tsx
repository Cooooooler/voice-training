import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { RecordingItem } from '@vt/shared';
import {
  LineChart,
  LoaderCircle,
  MoreHorizontalIcon,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ReactNode } from 'react';

function aiActionLabel(analyzing: boolean, analyzed: boolean): string {
  if (analyzing) return '正在ai分析';
  return analyzed ? '查看ai分析' : '进行ai分析';
}

export interface RecordingActionsMenuProps {
  item: RecordingItem;
  /** 被评估引用时的说明；有值就禁用删除 */
  inUse: string | undefined;
  aiAnalyzing: boolean;
  aiAnalyzed: boolean;
  onAnalyze: (item: RecordingItem) => void;
  onAiAnalyze: (item: RecordingItem) => void;
  onDelete: (rel: string) => void;
}

/** 录音行操作菜单：分析 / AI 分析 / 删除（表格与基线卡片共用） */
export function RecordingActionsMenu({
  item,
  inUse,
  aiAnalyzing,
  aiAnalyzed,
  onAnalyze,
  onAiAnalyze,
  onDelete,
}: Readonly<RecordingActionsMenuProps>): ReactNode {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={'更多操作 ' + item.rel}
        >
          <MoreHorizontalIcon aria-hidden="true" className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuGroup>
          <DropdownMenuLabel>操作</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => onAnalyze(item)}>
            <LineChart aria-hidden="true" />
            分析
          </DropdownMenuItem>
          <DropdownMenuItem
            aria-busy={aiAnalyzing || undefined}
            onSelect={() => onAiAnalyze(item)}
          >
            {aiAnalyzing ? (
              <span aria-hidden="true" className="inline-flex animate-spin">
                <LoaderCircle aria-hidden="true" />
              </span>
            ) : (
              <Sparkles aria-hidden="true" />
            )}
            {aiActionLabel(aiAnalyzing, aiAnalyzed)}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <Tooltip>
            <TooltipTrigger asChild>
              {/* 禁用菜单项不吃指针事件：由外层 span 承接悬停 */}
              <span
                className={
                  inUse
                    ? 'inline-flex w-full cursor-not-allowed rounded-sm [&>[role=menuitem]]:pointer-events-none'
                    : 'inline-flex w-full'
                }
              >
                <DropdownMenuItem
                  variant="destructive"
                  className="w-full"
                  disabled={Boolean(inUse)}
                  onSelect={() => onDelete(item.rel)}
                >
                  <Trash2 aria-hidden="true" />
                  删除
                </DropdownMenuItem>
              </span>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-[320px]">
              {inUse ?? '删除这段录音'}
            </TooltipContent>
          </Tooltip>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
