import { SAFETY } from '@vt/core';
import { Collapse, theme } from 'antd';
import type { ReactNode } from 'react';

export function SafetyPanel(): ReactNode {
  const { token } = theme.useToken();
  return (
    <Collapse
      items={[
        {
          key: 'safety',
          label: '安全红线 · 每次开练前扫一眼',
          children: (
            <ul
              className="m-0 pl-5"
              style={{ color: token.colorTextSecondary }}
            >
              {SAFETY.map((s) => (
                <li key={s} className="mb-[6px]">
                  {s}
                </li>
              ))}
            </ul>
          ),
        },
      ]}
    />
  );
}
