import { type GateMode } from '../key-gate';

export interface KeyFormProps {
  mode: GateMode;
  title: string;
  /** Why it asks, shown above the fields (e.g. "sealed to another key"). */
  note?: string;
  /** Ignore the key on this phone: only a dropped file will do. */
  needFile?: boolean;
  /** true: the key is ready; false: Cancel. */
  onDone: (ok: boolean) => void;
  /** Work to finish after the key is ready and before onDone(true) (e.g.
   *  fetch the session). The button shows a loader; Cancel is off meanwhile. */
  then?: () => Promise<void>;
  /** The form cannot be left now (key step or `then` running). */
  onBusy?: (busy: boolean) => void;
  /** Focus the first field on mount (the popover does; an inline form opened by a button too). */
  autoFocus?: boolean;
  className?: string;
}
