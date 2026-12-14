import { saveProfile, vtStore } from '@/lib/store';
import {
  ExportOutlined,
  FolderOpenOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { PageContainer } from '@ant-design/pro-components';
import { useStore } from '@tanstack/react-store';
import { DOW, todayISO } from '@vt/core';
import {
  App,
  Button,
  Card,
  DatePicker,
  InputNumber,
  Segmented,
  Typography,
  theme,
} from 'antd';
import dayjs from 'dayjs';
import { useCallback, useState, type ReactNode } from 'react';
import { useTheme, type ThemeMode } from '../theme';

const FALLBACK_DAYS = [1, 2, 3, 4, 5];

export default function SettingsPage(): ReactNode {
  const { message, modal } = App.useApp();
  const { token } = theme.useToken();
  // 导出功能要把整份 state 序列化，加上 profile/plan 两片，逐片拼装不如整体订阅，也顺带保证导出快照一致
  const state = useStore(vtStore);
  const today = todayISO();
  const { resolvedTheme: mode, mode: themeMode, setMode } = useTheme();

  const profile = state.profile;
  const profileKey =
    (profile.startDate || '') +
    '|' +
    String(profile.minutes || 20) +
    '|' +
    (profile.trainingDays ?? []).join(',');

  const [start, setStart] = useState<string>(
    () => profile.startDate || todayISO(),
  );
  const [days, setDays] = useState<number[]>(
    profile.trainingDays?.length ? profile.trainingDays.slice() : FALLBACK_DAYS,
  );
  const [minutes, setMinutes] = useState<number>(profile.minutes || 20);
  /** 已经同步进表单的 profile 快照；外部改了 profile 才重置表单 */
  const [appliedKey, setAppliedKey] = useState(profileKey);

  if (appliedKey !== profileKey) {
    setAppliedKey(profileKey);
    setStart(profile.startDate || todayISO());
    setDays(
      profile.trainingDays?.length
        ? profile.trainingDays.slice()
        : FALLBACK_DAYS,
    );
    setMinutes(profile.minutes || 20);
  }

  const toggleDay = useCallback((d: number): void => {
    setDays((prev) => {
      const i = prev.indexOf(d);
      if (i >= 0) return prev.length > 1 ? prev.filter((x) => x !== d) : prev;
      return [...prev, d].sort((a, b) => a - b);
    });
  }, []);

  const save = useCallback(
    (rebuildAll: boolean): void => {
      const min = Math.max(10, Math.min(40, Number(minutes) || 20));
      const patch = {
        startDate: start || todayISO(),
        trainingDays: days.slice(),
        minutes: min,
      };
      if (!state.plan) {
        saveProfile(patch, 'keep');
        message.warning('还没有路线，先去「复评」做基线');
        return;
      }
      saveProfile(patch, rebuildAll ? 'rebuildAll' : 'rebuildUpcoming');
      message.success(
        rebuildAll
          ? '已按当前分数重建全部日程（打卡记录保留）'
          : '已保留历史，重排今天及以后的练习',
      );
    },
    [days, message, minutes, start, state.plan],
  );

  const rebuildAll = useCallback((): void => {
    modal.confirm({
      title: '按当前分数重建全部日程',
      content:
        '按当前分数重建全部 12 周日程？已打卡记录会保留，但历史练习内容会变。',
      okText: '重建',
      okButtonProps: { danger: true },
      cancelText: '取消',
      onOk: () => save(true),
    });
  }, [modal, save]);

  const exportAll = useCallback(async (): Promise<void> => {
    const res = await window.vt.data.exportJson(
      JSON.stringify(state, null, 2),
      'voice-training-' + today + '.json',
    );
    if (res.ok) message.success('已导出到 ' + res.path);
    else if (res.error === '已取消') message.info('已取消导出');
    else message.error('导出失败：' + res.error);
  }, [message, state, today]);

  const openDataFolder = useCallback(async (): Promise<void> => {
    const res = await window.vt.data.openFolder();
    if (res.ok) message.success('已打开 ' + res.dir);
    else message.error('打开失败：' + res.error);
  }, [message]);

  const openRecFolder = useCallback(async (): Promise<void> => {
    const res = await window.vt.rec.openFolder();
    if (res.ok) message.success('已打开 ' + res.dir);
    else message.error('打开失败：' + res.error);
  }, [message]);

  const hintStyle = { fontSize: 12, color: token.colorTextSecondary };
  const labelStyle = { fontSize: 12, color: token.colorTextSecondary };

  return (
    <PageContainer
      title="设置"
      subTitle="训练设置 · 数据全部在本机"
      extra={
        <Button icon={<ExportOutlined />} onClick={() => void exportAll()}>
          导出全部数据（JSON）
        </Button>
      }
    >
      <div className="flex flex-col gap-[14px]">
        <Card title="训练设置">
          <div className="flex flex-col gap-[14px]">
            <div className="flex flex-col gap-[6px]">
              <Typography.Text style={labelStyle}>开始日期</Typography.Text>
              <DatePicker
                value={start ? dayjs(start) : null}
                onChange={(d) =>
                  setStart(d ? d.format('YYYY-MM-DD') : todayISO())
                }
                format="YYYY-MM-DD"
                allowClear={false}
                style={{ width: 180 }}
              />
            </div>

            <div className="flex flex-col gap-[6px]">
              <Typography.Text style={labelStyle}>训练日</Typography.Text>
              <div className="flex flex-wrap gap-[6px]">
                {DOW.map((name, d) => {
                  const on = days.includes(d);
                  return (
                    <Button
                      key={name}
                      type={on ? 'primary' : 'default'}
                      size="small"
                      onClick={() => toggleDay(d)}
                      style={{ minWidth: 52, opacity: on ? 1 : 0.75 }}
                    >
                      {name}
                    </Button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-[6px]">
              <Typography.Text style={labelStyle}>
                每次时长（分钟，10-40）
              </Typography.Text>
              <InputNumber
                min={10}
                max={40}
                step={5}
                value={minutes}
                onChange={(v) => setMinutes(typeof v === 'number' ? v : 20)}
                style={{ width: 120 }}
              />
            </div>

            <div className="flex flex-wrap gap-[10px]">
              <Button type="primary" onClick={() => save(false)}>
                保存并重建未完成的日程
              </Button>
              <Button onClick={rebuildAll}>按当前分数重建全部日程</Button>
            </div>
            <Typography.Text style={hintStyle}>
              「重建未完成」保留已打卡的历史，只重排今天及以后的练习。
            </Typography.Text>
          </div>
        </Card>

        <Card title="数据">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-[10px]">
              <Button
                icon={<FolderOpenOutlined />}
                onClick={() => void openDataFolder()}
              >
                打开 data 目录
              </Button>
              <Button
                icon={<FolderOpenOutlined />}
                onClick={() => void openRecFolder()}
              >
                打开 recordings 目录
              </Button>
            </div>
            <Typography.Text style={hintStyle}>
              data/state.json 是全部打卡与评估记录，明文可读，建议定期备份或放进
              git。
            </Typography.Text>
          </div>
        </Card>

        <Card title="外观">
          <div className="flex flex-col gap-[10px]">
            <div className="flex flex-wrap items-center gap-3">
              <Typography.Text style={labelStyle}>主题偏好</Typography.Text>
              <Segmented
                value={themeMode}
                onChange={(v) => setMode(v as ThemeMode)}
                options={[
                  { label: '浅色', value: 'light' },
                  { label: '深色', value: 'dark' },
                  { label: '跟随系统', value: 'system' },
                ]}
              />
              <Typography.Text style={hintStyle}>
                当前：{mode === 'dark' ? '深色' : '浅色'}
              </Typography.Text>
            </div>
            <div className="flex items-center gap-2">
              <ReloadOutlined
                style={{ color: token.colorTextSecondary, fontSize: 12 }}
              />
              <Typography.Text style={hintStyle}>
                与右上角开关读写同一个本地偏好。
              </Typography.Text>
            </div>
          </div>
        </Card>
      </div>
    </PageContainer>
  );
}
