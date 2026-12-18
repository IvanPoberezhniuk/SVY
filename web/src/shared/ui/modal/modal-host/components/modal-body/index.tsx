import { useState } from 'react';

import { Button } from '@/shared/ui/button';
import { Row } from '@/shared/ui/card';
import { PasswordField } from '@/shared/ui/form/password-field';
import { TextField } from '@/shared/ui/form/text-field';
import { Text } from '@/shared/ui/text';
import { acceptModal, cancelModal, type ModalRequest } from '@/shared/ui/modal/modal';

import s from '../../modal-host.module.css';
import { promptField } from '../../modal-host.helpers';

export function ModalBody({ req }: { req: ModalRequest }) {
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
