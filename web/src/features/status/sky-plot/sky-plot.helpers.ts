import { R } from './sky-plot.constants';

export function xy(el: number, az: number): [number, number] {
  const r = (R * (90 - Math.max(0, Math.min(90, el)))) / 90;
  const a = (az * Math.PI) / 180;
  return [r * Math.sin(a), -r * Math.cos(a)];
}
