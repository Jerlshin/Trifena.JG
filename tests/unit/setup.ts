import '@testing-library/jest-dom/vitest';

// Newer Node versions ship an empty localStorage global that hides the one from jsdom.
if (!globalThis.localStorage)
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: (globalThis as unknown as { jsdom: { window: Window } }).jsdom.window.localStorage,
  });
