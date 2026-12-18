import { cx } from '@/shared/lib/cx';
import { Dots, Icon, Text } from '@/shared/ui';

import s from '../../connect-overlay.module.css';
import { type OptionProps } from './link-option.types';

export function LinkOption({ icon, title, summary, have, lack = [], steps = [], footer, off, state, busyElsewhere, selected, focus, onClick }: OptionProps) {
  const id = `link-${icon}`;
  const gone = focus === 'gone';
  return (
    // The slot does the move (slide, shrink, collapse); the card inside keeps its own look.
    <div className={cx(s.slot, focus !== null && s[focus])} inert={gone} aria-hidden={gone || undefined}>
      <article className={cx(s.option, off !== null && s.disabled, selected && s.selected)}>
        <div className={s.head}>
          <span className={s.icon}><Icon name={icon} /></span>
          <button
            type="button"
            className={s.title}
            disabled={off !== null || busyElsewhere}
            aria-busy={state !== null && 'busy' in state}
            aria-describedby={id}
            onClick={onClick}
          >
            {title}
          </button>
        </div>
        <div id={id} className={s.content}>
          <p className={s.summary}>{summary}</p>
          <ul className={s.features}>
            {have.map((f) => <li key={f}><Icon name="check" /><span>{f}</span></li>)}
            {lack.map((f) => <li key={f} className={s.lack}><Icon name="x" /><span>{f}</span></li>)}
          </ul>
          {steps.length > 0 && (
            <ol className={s.steps}>
              {steps.map((st, i) => <li key={i}>{st}</li>)}
            </ol>
          )}
          <p className={s.footer}>{footer}</p>
        </div>
        {off !== null && <Text as="p" tone="caution" className={s.status}>{off}</Text>}
        {/* "connecting…" is always laid out and only made visible (opacity), so
            picking a card never changes its height or shifts the centred dialog. */}
        {off === null && (
          state !== null && 'error' in state
            ? <Text as="p" tone="err" role="alert" className={s.status}>{state.error}</Text>
            : (
              <Text as="p" aria-live="polite" aria-hidden={state === null} className={cx(s.status, s.busy, state === null && s.hidden)}>
                connecting<Dots />
              </Text>
            )
        )}
      </article>
    </div>
  );
}
