import { createContext } from 'react';

import { type Value } from './toggle-button-group.types';

export const Group = createContext<{ value: Value; onChange?: (v: Value) => void; disabled: boolean } | null>(null);
