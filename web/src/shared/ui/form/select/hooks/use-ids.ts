import { useId } from 'react';

export function useIds(idProp: string | undefined, helper: boolean) {
  const auto = useId();
  const id = idProp ?? auto;
  return { id, labelId: `${id}-label`, valueId: `${id}-value`, helperId: helper ? `${id}-helper` : undefined };
}
