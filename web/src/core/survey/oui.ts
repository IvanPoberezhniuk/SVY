// Vendor lookup from the first 3 BSSID bytes. oui.json is optional (built
// by scripts/build-oui.mjs from the IEEE list into public/, served next to
// the app); without it only the locally-administered bit is reported.

let table: Record<string, string> | null = null;
let loading: Promise<void> | null = null;

export function loadOui(): Promise<void> {
  loading ??= fetch('oui.json')
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, string>>) : {}))
    .then((t) => {
      table = t;
    })
    .catch(() => {
      table = {};
    });
  return loading;
}

/** "aa:bb:cc:dd:ee:ff" -> vendor name, "random" for locally administered, or "". */
export function vendorOf(bssid: string): string {
  const first = parseInt(bssid.slice(0, 2), 16);
  if ((first & 0x02) !== 0) return 'random';
  const key = bssid.slice(0, 8).replace(/:/g, '').toUpperCase();
  return table?.[key] ?? '';
}
