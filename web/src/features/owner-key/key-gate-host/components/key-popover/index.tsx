import {
  autoUpdate, flip, FloatingFocusManager, FloatingPortal, offset, shift, useDismiss, useFloating, useInteractions, useRole,
  useTransitionStatus,
} from '@floating-ui/react';
import { useLayoutEffect, useState, type CSSProperties } from 'react';

import { cx } from '@/shared/lib/cx';
import { popClass, popOrigin, popRowsClass } from '@/shared/ui';
import { theme } from '@/theme';
import { settleGate, type GateRequest } from '@/features/owner-key/key-gate';
import s from '@/features/owner-key/key-gate.module.css';

import { EDGE, GAP } from '../../key-gate-host.constants';
import { KeyForm } from '@/features/owner-key/key-form';

export function KeyPopover({ req }: { req: GateRequest }) {
  const { anchor } = req;
  const point = !(anchor instanceof Element);
  const { refs: { setFloating, setPositionReference }, floatingStyles, context } = useFloating({
    open: true,
    onOpenChange: (open) => { if (!open) settleGate(req.id, false); },
    // A clicked spot (clickAnchor) positions the popover; its element stays
    // the reference for dismissal (a press on it does not count as outside).
    elements: { reference: point ? (anchor.contextElement ?? null) : anchor },
    // A spot is a point: centre the popover under it.
    placement: req.placement ?? (point ? 'bottom' : 'bottom-end'),
    whileElementsMounted: autoUpdate,
    middleware: [offset(GAP), flip({ padding: EDGE }), shift({ padding: EDGE })],
  });
  useLayoutEffect(() => {
    if (point) setPositionReference(anchor);
  }, [point, anchor, setPositionReference]);
  // While the key step or its follow-up (req.then) runs, Escape and an
  // outside press do not close it.
  const [locked, setLocked] = useState(false);
  const dismiss = useDismiss(context, { enabled: !locked });
  const { getFloatingProps } = useInteractions([dismiss, useRole(context, { role: 'dialog' })]);
  // Enter animation only: the store unmounts the popover when it settles.
  const { status } = useTransitionStatus(context, { duration: { open: theme.motion.popMs } });
  const title = req.mode === 'unlock' ? 'Unlock owner key' : 'Owner key for recording';

  return (
    <FloatingPortal>
      <FloatingFocusManager context={context} modal={false} initialFocus={-1}>
        <div ref={setFloating} style={{ ...floatingStyles, '--pop-origin': popOrigin(context.placement) } as CSSProperties}
          className={cx(s.panel, popClass)} data-status={status} aria-label={title} {...getFloatingProps()}>
          <KeyForm mode={req.mode} note={req.note} needFile={req.needFile} title={title} className={popRowsClass}
            then={req.then} onBusy={setLocked} onDone={(ok) => settleGate(req.id, ok)} />
        </div>
      </FloatingFocusManager>
    </FloatingPortal>
  );
}
