import s from './modal-backdrop.module.css';

/** Scrim under a card modal that floats over a page (e.g. the session
 *  viewer). Render it as a sibling right before the card, outside any scroll
 *  container, and make the page under it `inert`. Clicks on it do nothing. */
export function ModalBackdrop() {
  return <div className={s.backdrop} aria-hidden />;
}
