import { theme } from '@/theme';

import { type IconName } from '../../../../icon';
import { type Tone } from '../../../../tone';
import { type ToastKind } from '../../../toast';

/** Look and time on screen per kind. */
export const KINDS: Record<ToastKind, { icon: IconName; tone: Tone; ms: number }> = {
  info: { icon: 'info', tone: 'accent', ms: theme.motion.toastMs },
  success: { icon: 'circleCheck', tone: 'ok', ms: theme.motion.toastMs },
  warn: { icon: 'alertTriangle', tone: 'warn', ms: theme.motion.toastLongMs },
  error: { icon: 'alertCircle', tone: 'err', ms: theme.motion.toastLongMs },
};
