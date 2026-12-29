import type { AuthAdapter } from '@core/data/types';
import { Lock, ShieldCheck, Sparkles } from 'lucide-react';
import { useState } from 'react';

export function SignInScreen({ auth }: { auth: AuthAdapter }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await auth.signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-5 py-12">
      <div className="surface-card w-full max-w-md p-8 sm:p-10">
        <div className="flex items-center gap-3">
          <div
            className="grid h-10 w-10 grid-cols-2 gap-1 rounded-[var(--radius-md)] border p-1.5"
            style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
            aria-hidden="true"
          >
            <span className="rounded-[3px]" style={{ backgroundColor: 'var(--accent)' }} />
            <span className="rounded-[3px]" style={{ backgroundColor: 'var(--border-strong)' }} />
            <span
              className="col-span-2 rounded-[3px]"
              style={{ backgroundColor: 'var(--text-primary)' }}
            />
          </div>
          <div>
            <span
              className="text-xs font-semibold uppercase tracking-[0.14em]"
              style={{ color: 'var(--text-muted)' }}
            >
              Trifena
            </span>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              Modular Personal &amp; Relational Life-OS
            </p>
          </div>
        </div>

        <h1
          className="mt-7 text-3xl font-medium tracking-tight"
          style={{ color: 'var(--text-primary)' }}
        >
          Quiet structure for the life you choose to hold.
        </h1>

        <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Assemble only the modules you want. Your space starts completely private—connections
          happen strictly through explicit invites and mutual consent.
        </p>

        <div className="mt-6 space-y-2.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
          <div className="flex items-center gap-2.5">
            <Lock
              className="h-4 w-4 shrink-0"
              style={{ color: 'var(--accent)' }}
              aria-hidden="true"
            />
            <span>Private by default · Zero public feeds or directory lookup</span>
          </div>
          <div className="flex items-center gap-2.5">
            <Sparkles
              className="h-4 w-4 shrink-0"
              style={{ color: 'var(--accent)' }}
              aria-hidden="true"
            />
            <span>Opt-in plugins · Disabling hides UI without losing history</span>
          </div>
          <div className="flex items-center gap-2.5">
            <ShieldCheck
              className="h-4 w-4 shrink-0"
              style={{ color: 'var(--accent)' }}
              aria-hidden="true"
            />
            <span>Full portable JSON export &amp; offline-ready PWA shell</span>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-[var(--radius-md)] border px-3.5 py-2.5 text-xs"
            style={{
              backgroundColor: 'var(--status-danger-bg)',
              borderColor: 'var(--status-danger)',
              color: 'var(--status-danger)',
            }}
          >
            {error}
          </div>
        )}

        <button
          type="button"
          onClick={handleSignIn}
          disabled={loading}
          className="mt-7 flex min-h-12 w-full cursor-pointer items-center justify-center gap-2.5 rounded-[var(--radius-md)] px-4 py-3 text-sm font-semibold transition-opacity hover:opacity-92 disabled:opacity-60"
          style={{
            backgroundColor: 'var(--accent)',
            color: 'var(--text-on-accent)',
          }}
        >
          {loading
            ? 'Signing in…'
            : auth.mode === 'firebase'
              ? 'Continue with Google'
              : 'Continue in Local Sandbox (Google Sign-In)'}
        </button>

        {auth.mode === 'local-sandbox' && (
          <p
            className="mt-4 rounded-[var(--radius-md)] px-3 py-2 text-[11px] leading-relaxed"
            style={{
              backgroundColor: 'var(--bg-surface-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <strong>Local Sandbox active:</strong> Add your Firebase Web credentials in{' '}
            <code>.env.local</code> to switch seamlessly to live Google Sign-In &amp; Cloud
            Firestore.
          </p>
        )}
      </div>
    </main>
  );
}
