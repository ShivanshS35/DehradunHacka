/** Types for the parts of the transitions.dev runtime HackCheck uses. */
export type Run = { finished: Promise<void>; cancel: () => void; element: Element };
export function scan(el: Element, options?: Record<string, unknown>): Run;
