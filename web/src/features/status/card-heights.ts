// Expected card heights (px) for the loading skeletons, so the page does not
// jump when the data lands. From the tokens: card border + padding 26, title
// 22, KeyValue margins 16, a row 19.6 (14 px x 1.4) + 4 gap, a paragraph
// 19.6 + 8 margin. Measured on the mock (USB, fix, no errors): Connection
// 178, GPS 277. Error rows (shown only once a counter is above 0) add to these.
export const CARD_H = {
  /** Link, last status, firmware, uptime, Bluetooth. */
  conn: 178,
  /** Link, last status, USB host. */
  connBle: 131,
  /** Also the min-height of the Connection + GPS row at md+ (status.module.css).
   *  Hint + 8 rows over USB (with "Rejected" or "Errors: none" last). */
  gps: 277,
  /** Hint + 3 rows + the Bluetooth note. */
  gpsBle: 186,
} as const;
