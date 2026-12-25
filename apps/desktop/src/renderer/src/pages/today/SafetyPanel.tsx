import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SAFETY } from '@vt/core/curriculum';
import { ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';

export function SafetyPanel(): ReactNode {
  return (
    <Card className="gap-4 border-border bg-accent/60 py-5">
      <CardHeader>
        <CardTitle className="vt-display flex items-center gap-2 text-[calc(16px*var(--vt-font-scale,1))] font-semibold text-foreground">
          <ShieldCheck className="size-4.5 text-primary" aria-hidden="true" />
          <span>安全红线 · 每次开练前扫一眼</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[calc(13px*var(--vt-font-scale,1))] leading-relaxed text-foreground">
          {SAFETY.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
