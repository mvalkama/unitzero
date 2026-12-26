import type { GameGlobals } from './types';
/** Global service locator. Filled by boot code before any system is constructed. */
export const G = { interactables: [], mode: 'foot', time: 0, dt: 0 } as unknown as GameGlobals;
