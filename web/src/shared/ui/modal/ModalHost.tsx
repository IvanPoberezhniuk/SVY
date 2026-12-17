// Renders the dialog at the head of the modal queue. Mounted once in App,
// next to <Toaster/>. A native <dialog> opened with showModal() gives the top
// layer, an inert background and a focus trap; Escape fires `cancel`.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { Button } from '../Button';
import { Row } from '../Card';
import { PasswordField } from '../form/PasswordField';
import { TextField, type TextFieldProps } from '../form/TextField';
import { Text } from '../Text';
import { acceptModal, cancelModal, modalState, onModal, type ModalRequest, type PromptOptions } from './modal';
import s from './Modal.module.css';

export function ModalHost() {
  const req = useSyncExternalStore(onModal, modalState);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (req && !d.open) d.showModal();
    if (!req && d.open) d.close();
    // React's autoFocus runs before showModal (the dialog is still hidden),
    // so focus by hand, also when the next queued request replaces this one.
    if (req) d.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }, [req]);

  return (
    <dialog
      ref={ref}
      className={s.modal}
      aria-labelledby="modal-title"
      aria-describedby={req?.message ? 'modal-message' : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (req) cancelModal(req.id);
      }}
      // A click on the dialog box itself (not its content) is the backdrop.
      onClick={(e) => { if (req && e.target === e.currentTarget) cancelModal(req.id); }}
    >
      {req && <ModalBody key={req.id} req={req} />}
    </dialog>
  );
}

function promptField(req: PromptOptions, text: string, setText: (t: string) => void): Omit<TextFieldProps, 'type'> {
  return {
    className: s.input,
    fullWidth: true,
    placeholder: req.placeholder,
    'aria-label': req.inputLabel ?? req.placeholder ?? req.title,
    autoComplete: req.autoComplete ?? 'off',
    value: text,
    onChange: (e) => setText(e.target.value),
  };
}

function ModalBody({ req }: { req: ModalRequest }) {
  const [text, setText] = useState('');
  const danger = req.tone === 'danger';
  return (
    <form
      className={s.body}
      onSubmit={(e) => {
        e.preventDefault();
        acceptModal(req.id, text);
      }}
    >
      <h2 id="modal-title">{req.title}</h2>
      {req.message && <Text as="p" id="modal-message" className={s.message}>{req.message}</Text>}
      {req.kind === 'prompt' && (req.inputType === 'password'
        ? <PasswordField {...promptField(req, text, setText)} data-autofocus />
        : <TextField {...promptField(req, text, setText)} data-autofocus />)}
      <Row className={s.actions}>
        <Button onClick={() => cancelModal(req.id)} data-autofocus={req.kind === 'confirm' && danger ? true : undefined}>
          {req.cancelLabel ?? 'Cancel'}
        </Button>
        <Button type="submit" variant={danger ? 'danger' : 'primary'} data-autofocus={req.kind === 'confirm' && !danger ? true : undefined}>
          {req.confirmLabel ?? 'OK'}
        </Button>
      </Row>
    </form>
  );
}
