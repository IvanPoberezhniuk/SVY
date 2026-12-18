// Renders the dialog at the head of the modal queue. Mounted once in App,
// next to <Toaster/>. A native <dialog> opened with showModal() gives the top
// layer, an inert background and a focus trap; Escape fires `cancel`.

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { cancelModal, modalState, onModal } from '../modal';
import s from './modal-host.module.css';

import { ModalBody } from './components/modal-body';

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
