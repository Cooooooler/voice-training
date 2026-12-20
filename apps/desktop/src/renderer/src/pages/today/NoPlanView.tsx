import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { PageHeader } from '@/components/ui/PageHeader';
import { ErrorBar } from '@/pages/today/ErrorBar';
import { SafetyPanel } from '@/pages/today/SafetyPanel';
import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';

export function NoPlanView({
  error,
}: Readonly<{ error: string | null }>): ReactNode {
  const navigate = useNavigate();
  return (
    <div>
      <PageHeader title="今日" subTitle="还没有训练路线" />
      <div className="flex flex-col gap-4">
        <ErrorBar error={error} />
        <Card>
          <CardHeader>
            <CardTitle className="vt-display text-[calc(20px*var(--vt-font-scale,1))] font-semibold text-foreground">
              先花 10 分钟做基线
            </CardTitle>
          </CardHeader>
          <CardContent>
            <CardDescription className="text-[calc(14px*var(--vt-font-scale,1))] leading-relaxed">
              没有基线就没法定制路线。去「基线」页：照着固定文本录一段 → 填 5
              个自评 → 提交，马上生成 100 天训练日路线。
            </CardDescription>
          </CardContent>
          <CardFooter className="justify-end">
            <Button onClick={() => void navigate({ to: '/assess' })}>
              去做基线
            </Button>
          </CardFooter>
        </Card>
        <Card className="py-4">
          <CardContent className="text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-muted-foreground">
            基线完成后这里会出现每天的练习。
          </CardContent>
        </Card>
        <SafetyPanel />
      </div>
    </div>
  );
}
