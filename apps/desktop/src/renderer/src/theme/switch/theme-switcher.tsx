import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useTheme, type ThemeMode } from '@/theme/ThemeProvider';
import { Monitor, Moon, Sun } from 'lucide-react';
import type { ReactNode } from 'react';

const OPTIONS: Array<{ key: ThemeMode; label: string; icon: ReactNode }> = [
  { key: 'light', label: '浅色', icon: <Sun aria-hidden="true" /> },
  { key: 'dark', label: '深色', icon: <Moon aria-hidden="true" /> },
  { key: 'system', label: '跟随系统', icon: <Monitor aria-hidden="true" /> },
];

export function ThemeSwitcher(): ReactNode {
  const { mode, setMode, resolvedTheme } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="切换主题">
          {resolvedTheme === 'dark' ? (
            <Moon data-icon="inline-start" aria-hidden="true" />
          ) : (
            <Sun data-icon="inline-start" aria-hidden="true" />
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuGroup>
          <DropdownMenuLabel>主题</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={mode}
            onValueChange={(value) => setMode(value as ThemeMode)}
          >
            {OPTIONS.map((o) => (
              <DropdownMenuRadioItem key={o.key} value={o.key}>
                {o.icon}
                {o.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
