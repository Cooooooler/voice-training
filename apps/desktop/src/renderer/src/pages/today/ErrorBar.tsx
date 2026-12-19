import { RevealTransition } from '@/components/ui/Motion';
import { Alert, AlertTitle } from '@/components/ui/alert';
import { useDeferredValue, type ReactNode } from 'react';

export function ErrorBar({
  error,
}: Readonly<{ error: string | null }>): ReactNode {
  const deferredError = useDeferredValue(error);
  return deferredError ? (
    <RevealTransition>
      <Alert variant="destructive">
        <AlertTitle>{deferredError}</AlertTitle>
      </Alert>
    </RevealTransition>
  ) : null;
}
