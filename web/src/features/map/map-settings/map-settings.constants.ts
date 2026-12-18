import { type Choice } from './map-settings.types';

export const VIEW: Choice<'view'> = { key: 'view', label: 'View', options: [{ value: '2d', label: '2D' }, { value: '3d', label: '3D' }] };
export const THEME: Choice<'theme'> = { key: 'theme', label: 'Theme', options: [{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }] };
export const BASE: Choice<'base'> = { key: 'base', label: 'Map', options: [{ value: 'plain', label: 'Plain' }, { value: 'satellite', label: 'Satellite' }] };
export const STREETS: Choice<'streets'> = { key: 'streets', label: 'Streets', options: [{ value: 'show', label: 'Show' }, { value: 'hide', label: 'Hide' }] };
