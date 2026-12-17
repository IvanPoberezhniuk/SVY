// Expected card heights (px) for the loading skeletons, so the page does not
// jump when the data lands. From the tokens: card border + padding 26, title
// 22, KeyValue margins 16, a row 19.6 (14 px x 1.4) + 4 gap, a paragraph
// 19.6 + 8 margin. Checked against the live page (USB, no fix): Connection
// 248, GPS 411.
export const CARD_H = {
  /** Link, device, last status + 5 rows from the USB status. */
  conn: 248,
  /** Link, device, last status, USB host on device. */
  connBle: 155,
  /** Also the min-height of the Connection + GPS row at md+ (Status.module.css).
   *  Two-line hint + 12 rows over USB ("Rejected lines" on two lines, plus
   *  "Last rejected"). A good link has no "Last rejected" row: 387. */
  gps: 411,
  /** Hint + 4 rows + the Bluetooth note. */
  gpsBle: 210,
} as const;
