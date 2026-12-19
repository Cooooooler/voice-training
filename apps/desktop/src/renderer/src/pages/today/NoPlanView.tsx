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
import { useNavigate } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { ErrorBar } from './ErrorBar';
import { SafetyPanel } from './SafetyPanel';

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
            <CardTitle className="vt-display text-[20px] font-semibold text-foreground">
              先花 10 分钟做基线
            </CardTitle>
          </CardHeader>
          <CardContent>
            <CardDescription className="text-[14px] leading-relaxed">
              没有基线就没法定制路线。去「复评」页：照着固定文本录一段 → 填 5
              个自评 → 提交，马上生成 12 周训练表。
            </CardDescription>
          </CardContent>
          <CardFooter>
            <Button onClick={() => void navigate({ to: '/assess' })}>
              去做基线
            </Button>
          </CardFooter>
        </Card>
        <Card className="py-4">
          <CardContent className="text-[13px] leading-relaxed text-muted-foreground">
            基线完成后这里会出现每天的练习。
          </CardContent>
        </Card>
        <SafetyPanel />
      </div>
    </div>
  );
}
