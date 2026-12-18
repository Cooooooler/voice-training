import { Alert } from 'antd';
import type { ReactNode } from 'react';

export function ErrorBar({
  error,
}: Readonly<{ error: string | null }>): ReactNode {
  return error ? <Alert type="error" showIcon message={error} /> : null;
}
