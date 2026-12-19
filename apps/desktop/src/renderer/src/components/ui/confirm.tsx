import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useSyncExternalStore, type ReactNode } from 'react';

export interface ConfirmOptions {
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly cancelLabel?: string;
  readonly destructive?: boolean;
  readonly onConfirm: () => void | Promise<void>;
}

interface ConfirmState {
  readonly current: ConfirmOptions | null;
}

let state: ConfirmState = { current: null };
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ConfirmState {
  return state;
}

/** 命令式确认框：任意位置调用，由 <ConfirmHost/> 统一渲染一个可控 Dialog */
export function confirmDialog(options: ConfirmOptions): void {
  state = { current: options };
  emit();
}

function close(): void {
  state = { current: null };
  emit();
}

function ConfirmBody({
  options,
}: {
  readonly options: ConfirmOptions;
}): ReactNode {
  const onConfirm = (): void => {
    close();
    void options.onConfirm();
  };
  return (
    <DialogContent showCloseButton={false} className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>{options.title}</DialogTitle>
        <DialogDescription>{options.description}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button variant="outline" onClick={close}>
          {options.cancelLabel ?? '取消'}
        </Button>
        <Button
          variant={options.destructive ? 'destructive' : 'default'}
          onClick={onConfirm}
        >
          {options.confirmLabel}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

/** 挂在应用根部（测试工具里也挂一份）的确认框宿主 */
export function ConfirmHost(): ReactNode {
  const { current } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return (
    <Dialog
      open={current !== null}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      {current ? <ConfirmBody options={current} /> : null}
    </Dialog>
  );
}
