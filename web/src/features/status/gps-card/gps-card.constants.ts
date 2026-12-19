/** Fix state in the folded card's summary. */
export const FIX_SHORT = { fix: 'FIX', no_fix: 'NO FIX', stale: 'STALE', not_present: 'NO GPS' } as const;

/** Rejected-line causes, shortest first word for the row, full for its tooltip. */
export const REJECT_PARTS = [
  ['binary', 'UBX', 'cut by UBX binary (0 once the module is configured)'],
  ['checksum', 'checksum', 'bad checksum'],
  ['format', 'fields', 'bad fields'],
  ['long', 'long', 'too long'],
] as const;
