import type { AuthAdapter } from '@core/data/types';
import { lights, preview as sample, useThemeSync } from '@core/theme/useTheme';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleDashed,
  Lock,
  Moon,
  MoonStar,
  Mountain,
  NotebookPen,
  Sun,
  Sunset,
  Users,
  Wallet,
  Waves,
} from 'lucide-react';
import { startTransition, useState, ViewTransition } from 'react';
import { Brand } from '../../design-system/Brand';
import { Landscape } from '../../design-system/Landscape';
import { Action, Problem } from '../../design-system/Primitives';
import { Ring } from '../../design-system/Ring';

const modules = ['Habits', 'Notes', 'Money'] as const;
type Sample = (typeof modules)[number];

function Preview({ light }: { light: 'light' | 'golden' | 'evening' | 'dark' }) {
  const night = light === 'dark' || light === 'evening';
  const [active, toggle] = useState<Sample[]>(['Habits', 'Notes']);
  const [steps, mark] = useState<string[]>(['Drink water']);
  const [note, write] = useState('');
  const [shared, share] = useState(false);
  const habits = night
    ? ['Read a chapter', 'Stretch', 'Set out tomorrow’s clothes']
    : ['Drink water', 'Walk by the river', 'Read a chapter'];
  const count = habits.filter((h) => steps.includes(h)).length;
  return (
    <>
      <section className="story" id="modules">
        <div className="story-copy">
          <p className="eyebrow">01　/　Modules</p>
          <h2>
            Only what <em>fits.</em>
          </h2>
          <p>
            Start with one of 16 modules or build your own in Forge. Switch one off and it stops
            loading. Your history stays yours.
          </p>
          <div className="line">
            {modules.map((name, i) => {
              const Icon = [CircleDashed, NotebookPen, Wallet][i] ?? Wallet;
              return (
                <Action
                  key={name}
                  aria-pressed={active.includes(name)}
                  onClick={() =>
                    toggle(
                      active.includes(name) ? active.filter((x) => x !== name) : [...active, name],
                    )
                  }
                >
                  <Icon size={17} />
                  {name}
                </Action>
              );
            })}
          </div>
          <p className="quiet">Try switching a module on or off. This preview resets on refresh.</p>
        </div>
        <section className="specimen stack" aria-label="Interactive preview">
          <div className="line eyebrow">
            <Lock size={14} /> Mine <span className="grow" />
            {lights.find(([id]) => id === light)?.[1]} scene
          </div>
          {active.length === 0 && <p>Room to start fresh. Choose a module to try it here.</p>}
          {active.includes('Habits') && (
            <div key={night ? 'night' : 'day'} className="sample-row">
              <div className="line">
                <h3 className="grow">Daily habits</h3>
                <span aria-live="polite">{count} of 3</span>
                <Ring value={count / 3} />
              </div>
              {habits.map((h) => (
                <button
                  key={h}
                  type="button"
                  aria-pressed={steps.includes(h)}
                  className="list-button"
                  onClick={() =>
                    mark(steps.includes(h) ? steps.filter((x) => x !== h) : [...steps, h])
                  }
                >
                  <span>{steps.includes(h) && <Check size={15} />}</span>
                  {h}
                </button>
              ))}
            </div>
          )}
          {active.includes('Notes') && (
            <label className="sample-row stack">
              Scratchpad
              <textarea
                className="input"
                placeholder="A thought to keep…"
                value={note}
                onChange={(e) => write(e.target.value)}
              />
            </label>
          )}
          {active.includes('Money') && (
            <div className="sample-row">
              <div className="line">
                <h3 className="grow">Travel budget</h3>€320 of €800
              </div>
              <div className="track">
                <i className="sample-budget" />
              </div>
            </div>
          )}
        </section>
      </section>
      <section className="story" id="together">
        <div className="story-copy">
          <p className="eyebrow">02　/　Together</p>
          <h2>
            A little space <em>for us.</em>
          </h2>
          <p>
            Your space starts private. After you both approve a connection, choose what to share.
            Give a partner access to totals, or work together in a circle.
          </p>
          <Action tone="tonal" aria-pressed={shared} onClick={() => share(!shared)}>
            <Users size={18} />
            {shared ? 'Stop sharing totals' : 'Preview sharing totals'}
          </Action>
        </div>
        <div className="sample-spaces" aria-live="polite">
          <div>
            <Lock />
            <h3>Mine</h3>
            <p>Walk by the river</p>
            <p>Read a chapter</p>
          </div>
          <div>
            <Users />
            <h3>Partner sees</h3>
            <p>{shared ? '2 habits completed' : 'Nothing shared'}</p>
          </div>
        </div>
      </section>
    </>
  );
}

export function SignInScreen({ auth }: { auth: AuthAdapter }) {
  const [busy, wait] = useState(false);
  const [failed, fail] = useState(false);
  const [light, change] = useState<'light' | 'golden' | 'evening' | 'dark'>(() =>
    matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light',
  );
  const [world, visit] = useState<'river' | 'coast'>('river');
  useThemeSync(light, 'sage', 'linen', 'balanced', 100, true, { artWorld: world });
  function turn(next: () => void) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) next();
    else startTransition(next);
  }
  async function signIn() {
    if (busy) return;
    wait(true);
    fail(false);
    try {
      sample.artWorld = world;
      sample.themeMode = light;
      await auth.signInWithGoogle();
    } catch {
      fail(true);
    } finally {
      wait(false);
    }
  }
  return (
    <main className="welcome">
      <section className="cover" aria-label="Trifena">
        <ViewTransition key={world + light} name="landscape">
          <Landscape />
        </ViewTransition>
        <header className="mast">
          <Brand />
          <nav aria-label="Explore Trifena">
            <a href="#modules">Modules</a>
            <a href="#together">Together</a>
            <a href="#ownership">Your data</a>
          </nav>
          <Action disabled={busy} onClick={signIn}>
            Sign in <ArrowUpRight size={18} />
          </Action>
        </header>
        <div className="opening">
          <div className="folio eyebrow">
            {world === 'river' ? '01　The river valley' : '02　The open coast'}
          </div>
          <h1>
            Your life,
            <br />
            <em>in rhythm.</em>
          </h1>
          <p>
            A place for your habits, notes, money and the little things you want to remember.
            Private until you choose to share.
          </p>
          <div className="line">
            <Action disabled={busy} onClick={signIn} tone="primary">
              {auth.mode === 'firebase' ? (
                <svg aria-hidden="true" viewBox="0 0 24 24" width="19" fill="currentColor">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32 6.54 6.54 0 0 1-3.72 1.05A6.64 6.64 0 1 1 12 5.37a5.96 5.96 0 0 1 4.2 1.64l3.13-3.14A10.5 10.5 0 0 0 12 1a11 11 0 1 0 0 22c6.32 0 10.56-4.44 10.56-10.75z" />
                </svg>
              ) : (
                <ArrowRight size={18} />
              )}
              {busy
                ? 'Signing in…'
                : auth.mode === 'firebase'
                  ? 'Continue with Google'
                  : 'Continue locally'}
            </Action>
            <a href="#modules">
              Try it out <ArrowDown size={17} />
            </a>
          </div>
          {failed && (
            <Problem>
              Sign-in didn’t finish. Check your connection and allow the Google window, then try
              again.
            </Problem>
          )}
        </div>
        <div className="cover-studio">
          <fieldset className="scene-dial" aria-label="Art world">
            <button
              type="button"
              aria-pressed={world === 'river'}
              onClick={() => turn(() => visit('river'))}
            >
              <Mountain size={17} /> River
            </button>
            <button
              type="button"
              aria-pressed={world === 'coast'}
              onClick={() => turn(() => visit('coast'))}
            >
              <Waves size={17} /> Coast
            </button>
          </fieldset>
          <fieldset className="scene-dial" aria-label="Preview a scene">
            {(
              [
                ['light', 'Morning', Sun],
                ['golden', 'Golden hour', Sunset],
                ['evening', 'Evening', Moon],
                ['dark', 'Night', MoonStar],
              ] as const
            ).map(([key, name, Icon]) => (
              <button
                key={key}
                type="button"
                aria-label={name}
                aria-pressed={light === key}
                onClick={() => turn(() => change(key))}
              >
                <Icon size={17} />
                <span>{name}</span>
              </button>
            ))}
          </fieldset>
        </div>
      </section>
      <Preview light={light} />
      <section className="story" id="ownership">
        <div className="story-copy">
          <p className="eyebrow">03　/　Your data</p>
          <h2>
            Yours to <em>keep.</em>
          </h2>
          <p>
            Install Trifena on your phone, tablet, or laptop. Work offline and sync when you
            reconnect. Take your history with you in a full backup, a spreadsheet, or a Markdown
            vault.
          </p>
          <Action tone="primary" onClick={signIn} disabled={busy}>
            Start your space <ArrowRight size={18} />
          </Action>
          {failed && <Problem>Sign-in didn’t finish. Check your connection and try again.</Problem>}
        </div>
        <div className="endpaper" aria-hidden="true" />
      </section>
      <footer className="mast">
        <Brand />
        <a href="#modules">Explore modules ↑</a>
      </footer>
    </main>
  );
}
