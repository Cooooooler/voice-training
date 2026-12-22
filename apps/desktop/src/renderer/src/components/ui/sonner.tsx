import { Toaster as Sonner, type ToasterProps } from 'sonner';

/**
 * sonner 宿主：明暗由 AppOverlays 从主题上下文传入，避免与 ThemeProvider 循环依赖。
 * 应用内 toast 走 @/components/ui/toast 的 sonnerToast.custom(ToastCard)，
 * 所以这里不再传 icons / 默认配色（custom toast 不渲染 sonner 自带图标与 data-styled 外观）。
 */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      style={{ fontFamily: 'var(--vt-font-body)', ...props.style }}
      toastOptions={{
        style: {
          background: 'transparent',
          border: 'none',
          boxShadow: 'none',
          padding: 0,
          width: 'auto',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
