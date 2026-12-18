import { cnoGrade, type CnoGrade } from '@/core/gnss';
import { toneClass, type Tone } from '@/shared/ui';

const GRADE_TONE: Record<CnoGrade, Tone> = { strong: 'ok', ok: 'warn', weak: 'caution', none: 'muted' };

export const cnoTone = (cno: number): Tone => GRADE_TONE[cnoGrade(cno)];
export const cnoClass = (cno: number): string | undefined => toneClass(cnoTone(cno));
