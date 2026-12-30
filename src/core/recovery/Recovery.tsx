import { type ReactNode, useEffect, useState } from 'react';
import { Action, Recover, Skeleton, ViewBoundary } from '../../design-system/Primitives';
import { clearAndReload, isCodeError, reloadFresh } from '.';

function describe(error: unknown) {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}
export function RecoveryNotice({
  error,
  label,
  retry,
  page = false,
}: {
  error: unknown;
  label: string;
  retry?: () => void;
  page?: boolean;
}) {
  const [busy, work] = useState(false);
  const offline = !navigator.onLine;
  const code = isCodeError(error);
  const words =
    code && offline
      ? 'This part has not been downloaded to this device yet. Connect once and it will open offline from then on.'
      : code
        ? 'A part of Trifena didn’t arrive. This can happen right after an update or on a weak connection.'
        : 'Something unexpected happened here. The rest of your space is unaffected.';
  const run = (job: () => Promise<void>) => () => {
    work(true);
    void job();
  };
  return (
    <Recover
      page={page}
      title={`Couldn’t open ${label}`}
      details={`${describe(error)}\n${location.pathname} · ${navigator.onLine ? 'online' : 'offline'}`}
      actions={
        <>
          {retry && (
            <Action tone="primary" disabled={busy} onClick={retry}>
              Try again
            </Action>
          )}
          <Action tone={retry ? 'tonal' : 'primary'} disabled={busy} onClick={run(reloadFresh)}>
            Reload Trifena
          </Action>
          <Action disabled={busy} onClick={run(clearAndReload)}>
            Clear local cache & retry
          </Action>
        </>
      }
    >
      {words} Your records and drafts are safe.
    </Recover>
  );
}
/** One failed view leaves its neighbours and the rest of the workspace usable. */
export function SafeView({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ViewBoundary
      fallback={(error, retry) => <RecoveryNotice error={error} label={label} retry={retry} />}
    >
      {children}
    </ViewBoundary>
  );
}
/** The router’s own error page, for anything no closer boundary caught. */
export function RecoveryPage({ error, reset }: { error: unknown; reset: () => void }) {
  return <RecoveryNotice page error={error} label="Trifena" retry={reset} />;
}
/** Nobody should look at a placeholder without a way out. */
export function Waiting({ label }: { label?: string }) {
  // Most waits end within a few frames. A placeholder that only flashes makes them feel longer.
  const [begun, begin] = useState(false);
  const [late, wait] = useState(false);
  const [busy, work] = useState(false);
  useEffect(() => {
    const timers = [setTimeout(() => begin(true), 200), setTimeout(() => wait(true), 8_000)];
    return () => timers.forEach(clearTimeout);
  }, []);
  return (
    <main className="page" aria-busy={!late}>
      {begun && <Skeleton label={label} />}
      {late && (
        <Recover
          title="This is taking longer than usual"
          actions={
            <>
              <Action tone="primary" disabled={busy} onClick={() => location.reload()}>
                Try again
              </Action>
              <Action
                disabled={busy}
                onClick={() => {
                  work(true);
                  void clearAndReload();
                }}
              >
                Clear local cache & retry
              </Action>
            </>
          }
        >
          {navigator.onLine
            ? 'The connection is slow or blocked. Trifena keeps trying in the background.'
            : 'You are offline, and this device has no copy of your space yet.'}{' '}
          Your records and drafts are safe.
        </Recover>
      )}
    </main>
  );
}
