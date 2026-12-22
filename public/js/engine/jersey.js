import { JERSEY_COLORS } from '../data.js';
/** the builder's jersey swatch as a uniform */
export function HEX(name) { const c = JERSEY_COLORS[name], main = typeof c === 'string' ? c : c?.main || c?.base || c?.[0] || '#c4122a', n = parseInt(main.slice(1), 16), l = (.3 * (n >> 16) + .59 * (n >> 8 & 255) + .11 * (n & 255)) / 255; return { main, trim: l > .6 ? '#c4122a' : '#f4f4f6' }; }
