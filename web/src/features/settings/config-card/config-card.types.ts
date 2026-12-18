import { type Config } from '@/core/api';

export type Load = { kind: 'usb_only' } | { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ok'; config: Config };
