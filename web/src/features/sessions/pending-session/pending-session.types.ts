/** Last try with the current key: a wrong key or another failure. */
export type Attempt = { wrong: string } | { error: string } | null;
