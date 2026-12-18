export interface MenuAction {
  key: string;
  label: string;
  /** One dim line under the label: what the action gives. */
  hint?: string;
  /** The current choice of a pick-one menu (speed): marked with a check. */
  checked?: boolean;
  onSelect: () => void;
}
