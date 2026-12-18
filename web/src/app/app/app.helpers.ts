import { type Island } from '@/shared/hooks/use-chrome';

export const sameIsland = (a: Island | null, b: Island | null): boolean =>
  a === b || (a !== null && b !== null && a.left === b.left && a.right === b.right && a.height === b.height);
