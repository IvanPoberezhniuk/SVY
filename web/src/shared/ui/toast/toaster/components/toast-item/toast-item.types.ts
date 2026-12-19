import { type ToastItem as Toast } from '../../../toast';

export interface ToastItemProps {
  toast: Toast;
  /** 0 = the newest. */
  depth: number;
  /** Part of a collapsed pile. */
  piled: boolean;
  /** Hold the auto-dismiss timer. */
  paused: boolean;
  onDismiss: (id: number) => void;
}
