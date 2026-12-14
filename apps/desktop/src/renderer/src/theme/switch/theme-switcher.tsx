import { MonitorOutlined, MoonOutlined, SunOutlined } from '@ant-design/icons';
import { Button, Dropdown } from 'antd';
import type { ReactNode } from 'react';
import { useTheme, type ThemeMode } from '../ThemeProvider';

const OPTIONS: Array<{ key: ThemeMode; label: string; icon: ReactNode }> = [
  { key: 'light', label: '浅色', icon: <SunOutlined /> },
  { key: 'dark', label: '深色', icon: <MoonOutlined /> },
  { key: 'system', label: '跟随系统', icon: <MonitorOutlined /> },
];

export function ThemeSwitcher(): ReactNode {
  const { mode, setMode, resolvedTheme } = useTheme();
  const triggerIcon =
    resolvedTheme === 'dark' ? <MoonOutlined /> : <SunOutlined />;

  return (
    <Dropdown
      trigger={['click']}
      menu={{
        selectedKeys: [mode],
        items: OPTIONS.map((o) => ({
          key: o.key,
          label: o.label,
          icon: o.icon,
        })),
        onClick: ({ key }) => setMode(key as ThemeMode),
      }}
    >
      <Button type="text" icon={triggerIcon} aria-label="切换主题" />
    </Dropdown>
  );
}
