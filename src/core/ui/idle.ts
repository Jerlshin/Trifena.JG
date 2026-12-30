/** Work nobody is waiting for. Safari has no idle callback, so it gets a short pause instead. */
export function whenIdle(run: () => void, timeout = 2_000): () => void {
  if ('requestIdleCallback' in globalThis) {
    const id = requestIdleCallback(run, { timeout });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(run, 120);
  return () => clearTimeout(id);
}
