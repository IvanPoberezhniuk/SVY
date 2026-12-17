// Queue behind our own confirm/prompt dialog (replaces window.confirm and
// window.prompt). Components ask through useConfirm()/usePrompt(); <ModalHost/>
// renders the request at the head of the queue. One dialog at a time: a
// request made while another is shown waits its turn (FIFO), it never
// replaces the open one.

export type ModalTone = 'default' | 'danger';

interface BaseOptions {
  title: string;
  message?: string;
  /** Label of the confirm button. Default "OK". */
  confirmLabel?: string;
  /** Label of the cancel button. Default "Cancel". */
  cancelLabel?: string;
  /** `danger`: red confirm button, and focus starts on Cancel. */
  tone?: ModalTone;
}

export type ConfirmOptions = BaseOptions;

export interface PromptOptions extends BaseOptions {
  /** `password` masks the input (passphrases). Default `text`. */
  inputType?: 'text' | 'password';
  placeholder?: string;
  autoComplete?: string;
  /** Label for screen readers; defaults to the placeholder or the title. */
  inputLabel?: string;
}

export type ModalRequest =
  | ({ kind: 'confirm'; id: number } & ConfirmOptions)
  | ({ kind: 'prompt'; id: number } & PromptOptions);

type Answer = boolean | string | null;

interface Pending {
  req: ModalRequest;
  resolve: (v: Answer) => void;
}

let queue: Pending[] = [];
let current: ModalRequest | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function publish(): void {
  const head = queue[0]?.req ?? null;
  if (head === current) return;
  current = head;
  listeners.forEach((fn) => fn());
}

const cancelValue = (req: ModalRequest): Answer => (req.kind === 'confirm' ? false : null);

function settle(id: number, value: (req: ModalRequest) => Answer): void {
  const i = queue.findIndex((p) => p.req.id === id);
  if (i < 0) return;
  const [p] = queue.splice(i, 1);
  queue = [...queue];
  p.resolve(value(p.req));
  publish();
}

export function openConfirm(opts: ConfirmOptions): { id: number; result: Promise<boolean> } {
  const id = nextId++;
  const result = new Promise<boolean>((resolve) => {
    queue = [...queue, { req: { kind: 'confirm', id, ...opts }, resolve: (v) => resolve(v === true) }];
  });
  publish();
  return { id, result };
}

export function openPrompt(opts: PromptOptions): { id: number; result: Promise<string | null> } {
  const id = nextId++;
  const result = new Promise<string | null>((resolve) => {
    queue = [...queue, { req: { kind: 'prompt', id, ...opts }, resolve: (v) => resolve(typeof v === 'string' ? v : null) }];
  });
  publish();
  return { id, result };
}

/** The user confirmed: `true` for a confirm, the typed text for a prompt. */
export function acceptModal(id: number, text = ''): void {
  settle(id, (req) => (req.kind === 'confirm' ? true : text));
}

/** Cancel, Escape, backdrop click, or the asking component went away. */
export function cancelModal(id: number): void {
  settle(id, cancelValue);
}

export const modalState = (): ModalRequest | null => current;

export function onModal(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
