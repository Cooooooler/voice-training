import { submitAssessment, vtStore } from '@/lib/store';
import {
  PageContainer,
  ProTable,
  type ProColumns,
} from '@ant-design/pro-components';
import { useNavigate } from '@tanstack/react-router';
import { useStore } from '@tanstack/react-store';
import { BASELINE_SCRIPT, DIMS } from '@vt/core';
import type { Assessment, ScoreKey, Scores } from '@vt/shared';
import {
  App,
  Button,
  Card,
  Checkbox,
  Collapse,
  Input,
  InputNumber,
  Slider,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useState, type ReactNode } from 'react';

const GOALS = [
  '日常对话',
  '工作/会议',
  '客服电话',
  '公共场所',
  '线上出镜',
  '完全过渡',
];

const DEFAULTS: Record<ScoreKey, number> = {
  size: 50,
  pitch: 50,
  melody: 50,
  artic: 50,
  comfort: 60,
};

/** 复评历史：at 做 rowKey；时间 / 周次 / 音高 / 自评五项 / 备注，原有信息一项不少 */
const HISTORY_COLUMNS: ProColumns<Assessment>[] = [
  {
    title: '时间',
    dataIndex: 'at',
    valueType: 'dateTime',
    render: (_, a) => dayjs(a.at).format('YYYY-MM-DD HH:mm'),
  },
  {
    title: '周次',
    dataIndex: 'weekIndex',
    valueType: 'digit',
    render: (_, a) => '第 ' + a.weekIndex + ' 周',
  },
  {
    title: '音高（F0）',
    dataIndex: 'f0',
    valueType: 'digit',
    render: (_, a) => (a.f0 ? a.f0 + ' Hz' : '—'),
  },
  {
    title: '自评（五项）',
    dataIndex: 'self',
    valueType: 'digit',
    render: (_, a) =>
      DIMS.map((d) => d.label + ' ' + a.self[d.key]).join(' · '),
  },
  {
    title: '备注',
    dataIndex: 'note',
    render: (_, a) => a.note || '—',
  },
];

function initialSelf(scores: Scores | null): Record<ScoreKey, number> {
  const out = { ...DEFAULTS };
  if (!scores) return out;
  DIMS.forEach((d) => {
    const v = scores[d.key];
    if (typeof v === 'number') out[d.key] = v;
  });
  return out;
}

export default function AssessPage(): ReactNode {
  // 本页要读 scores / profile / plan / assessments 四张切片，且 assessments 还要 reverse() 出新数组，
  // 逐片选择器每次都会返回新引用导致无限重渲染，所以整体订阅。
  const state = useStore(vtStore);
  const navigate = useNavigate();
  const { message } = App.useApp();

  const [self, setSelf] = useState<Record<ScoreKey, number>>(() =>
    initialSelf(state.scores),
  );
  const [f0, setF0] = useState<number | null>(null);
  const [goals, setGoals] = useState<string[]>(() =>
    state.profile.goals?.length ? state.profile.goals.slice() : ['日常对话'],
  );
  const [note, setNote] = useState('');

  const hint = state.plan
    ? '这是第 ' +
      (state.assessments.length + 1) +
      ' 次评估。提交后，今天及以后的练习会按新分数重排，已打卡的历史不动。'
    : '第一次进来先做基线：录一段固定文本 → 填 5 个自评 → 生成 12 周路线。';

  const history = state.assessments.slice().reverse();

  const submit = (): void => {
    const res = submitAssessment({
      self,
      f0: typeof f0 === 'number' && f0 > 0 ? f0 : null,
      goals,
      note,
    });
    if (res.first) {
      message.success(
        '路线已生成：12 周，共 ' +
          (state.plan ? state.plan.weeks.length : 12) * 5 +
          ' 个训练日',
      );
    } else {
      message.success('已按新分数重排今天及以后的练习');
    }
    setSelf({ ...DEFAULTS });
    setF0(null);
    setNote('');
  };

  return (
    <PageContainer
      title="基线 / 复评"
      subTitle={
        state.plan
          ? '第 ' + (state.assessments.length + 1) + ' 次评估'
          : '首次基线'
      }
      extra={
        <Button type="primary" onClick={submit}>
          提交并重排路线
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <Typography.Text type="secondary">{hint}</Typography.Text>

        <Collapse
          size="small"
          items={[
            {
              key: 'script',
              label: BASELINE_SCRIPT.title,
              children: BASELINE_SCRIPT.lines.map((line) => (
                <Typography.Paragraph
                  key={line}
                  style={{ margin: '4px 0', fontSize: 13 }}
                >
                  {line}
                </Typography.Paragraph>
              )),
            },
          ]}
        />

        <Typography.Text type="secondary">
          自评（0 最差 / 100 最好，凭第一次听自己录音的直觉填）
        </Typography.Text>

        <div className="flex flex-col gap-1">
          {DIMS.map((d) => (
            <div key={d.key} className="flex items-center gap-[10px]">
              <Typography.Text style={{ width: 76, flex: '0 0 auto' }}>
                {d.label}
              </Typography.Text>
              <div className="min-w-0 flex-1">
                <Slider
                  min={0}
                  max={100}
                  step={5}
                  value={self[d.key]}
                  onChange={(v) => setSelf((prev) => ({ ...prev, [d.key]: v }))}
                />
              </div>
              <Typography.Text
                type="secondary"
                style={{
                  width: 32,
                  flex: '0 0 auto',
                  textAlign: 'right',
                  fontSize: 12,
                }}
              >
                {self[d.key]}
              </Typography.Text>
            </div>
          ))}
        </div>

        <div>
          <Typography.Text type="secondary">
            习惯说话音高（Hz，可选）
          </Typography.Text>
          <div className="mt-[6px] flex items-center gap-2">
            <InputNumber
              min={60}
              max={400}
              step={1}
              placeholder="例如 175"
              value={f0}
              onChange={(v) => setF0(typeof v === 'number' ? v : null)}
              style={{ width: 140 }}
            />
            <Button onClick={() => void navigate({ to: '/record' })}>
              去测（录音页有实时音高）
            </Button>
          </div>
        </div>

        <div>
          <Typography.Text type="secondary">
            主要使用场景（多选，影响迁移练习的排期）
          </Typography.Text>
          <div className="mt-[6px] flex">
            <Checkbox.Group
              options={GOALS}
              value={goals}
              onChange={(v) => setGoals(v as string[])}
            />
          </div>
        </div>

        <div>
          <Typography.Text type="secondary">备注</Typography.Text>
          <Input.TextArea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            style={{ marginTop: 6, width: '100%' }}
          />
        </div>

        <div className="flex">
          <Button type="primary" onClick={submit}>
            提交并重排路线
          </Button>
        </div>

        <Card title="复评历史">
          <ProTable<Assessment>
            ghost
            rowKey="at"
            columns={HISTORY_COLUMNS}
            dataSource={history}
            search={false}
            options={false}
            pagination={false}
            locale={{ emptyText: '还没有评估记录。' }}
          />
        </Card>
      </div>
    </PageContainer>
  );
}
