import { PageContainer } from '@ant-design/pro-components';
import { useNavigate } from '@tanstack/react-router';
import { Button, Card, Typography } from 'antd';
import type { ReactNode } from 'react';
import { ErrorBar } from './ErrorBar';
import { SafetyPanel } from './SafetyPanel';

export function NoPlanView({
  error,
}: Readonly<{ error: string | null }>): ReactNode {
  const navigate = useNavigate();
  return (
    <PageContainer title="今日" subTitle="还没有训练路线">
      <div className="flex flex-col gap-3">
        <ErrorBar error={error} />
        <Card>
          <Typography.Title level={4} style={{ marginTop: 0 }}>
            先花 10 分钟做基线
          </Typography.Title>
          <Typography.Paragraph type="secondary">
            没有基线就没法定制路线。去「复评」页：照着固定文本录一段 → 填 5
            个自评 → 提交，马上生成 12 周训练表。
          </Typography.Paragraph>
          <Button
            type="primary"
            onClick={() => void navigate({ to: '/assess' })}
          >
            去做基线
          </Button>
        </Card>
        <Card>
          <Typography.Text type="secondary">
            基线完成后这里会出现每天的练习。
          </Typography.Text>
        </Card>
        <SafetyPanel />
      </div>
    </PageContainer>
  );
}
