import s from './Dots.module.css';

/** Animated "..." for a pending action: <>connecting<Dots /></>. */
export function Dots() {
  return (
    <span className={s.dots} aria-hidden="true">
      <span>.</span><span>.</span><span>.</span>
    </span>
  );
}
