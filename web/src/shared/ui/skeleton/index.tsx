import type { CSSProperties } from 'react';
import { cx } from '@/shared/lib/cx';
import s from './skeleton.module.css';

export type SkeletonShape = 'square' | 'rounded' | 'circle';

export interface SkeletonProps {
  /** Corner form. Default `rounded`. */
  shape?: SkeletonShape;
  /** Number = px. Defaults to the full width of the parent. */
  width?: number | string;
  /** Number = px. Defaults to `1em`; a circle with only `width` stays 1:1. */
  height?: number | string;
  /** Pulse animation (off anyway under prefers-reduced-motion). Default true. */
  animation?: boolean;
  className?: string;
  style?: CSSProperties;
}

/** Loading placeholder for content whose size is known before its data. */
export function Skeleton({ shape = 'rounded', width, height, animation = true, className, style }: SkeletonProps) {
  return (
    <span
      aria-hidden
      className={cx(s.skeleton, s[shape], animation && s.pulse, className)}
      style={{ width, height, ...style }}
    />
  );
}
