import s from './fade.module.css';

/** Classes for an animated fade: `className={cx(..., fadeClass(isFadedOut))}`. */
export const fadeClass = (out: boolean): string => (out ? `${s.fade} ${s.out}` : s.fade);
