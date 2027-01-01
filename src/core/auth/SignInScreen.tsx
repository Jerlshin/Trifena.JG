import { type AuthAdapter, type SignInStop, SignInStopped } from '@core/data/types';
import { SafeView } from '@core/recovery/Recovery';
import { paint, unroll, useKeptPrints } from '@core/theme/plates';
import {
  type ArtStyle,
  daylight,
  firstStyle,
  firstWorld,
  preview as sample,
  useThemeSync,
  type World,
  worlds,
} from '@core/theme/useTheme';
import { loadable } from '@core/ui/loadable';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Brush,
  Feather,
  Flower2,
  Leaf,
  Moon,
  MoonStar,
  Mountain,
  Palette,
  Pause,
  Play,
  Sun,
  Sunset,
  Waves,
  X,
} from 'lucide-react';
import { startTransition, useEffect, useRef, useState, ViewTransition } from 'react';
import { Brand } from '../../design-system/Brand';
import { Landscape } from '../../design-system/Landscape';
import { Action, Problem } from '../../design-system/Primitives';
import { useMedia } from '../../design-system/useMedia';

const Chapters = loadable(() => import('./WelcomeChapters'));
const hours = [
  ['light', 'Morning', Sun],
  ['golden', 'Golden hour', Sunset],
  ['evening', 'Evening', Moon],
  ['dark', 'Night', MoonStar],
] as const;
type Hour = (typeof hours)[number][0];
const places = [
  ['river', 'River', Mountain],
  ['letter', 'Letter', Feather],
  ['coast', 'Coast', Waves],
] as const;
const hands = [
  ['natural', 'Natural', Leaf],
  ['artistic', 'Artistic', Palette],
  ['painting', 'Painting', Brush],
] as const;
type Choice = { world?: World; light?: Hour; style?: ArtStyle };
const reasons: Record<SignInStop, string> = {
  closed: 'The Google window closed before you were signed in. Open it again whenever you like.',
  blocked:
    'Your browser held the Google window back. Tap the button once more. If nothing opens, visit Trifena in Safari or Chrome itself, not inside another app.',
  offline:
    'There is no connection right now. Signing in needs one. Everything after that works offline.',
  failed: 'Google could not finish signing you in. Please try again in a moment.',
};

function Dedication() {
  const paper = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        className="sealed-note"
        onClick={() => paper.current?.showModal()}
        aria-haspopup="dialog"
      >
        <span className="wax">
          <Flower2 size={20} aria-hidden />
        </span>
        A note for you
      </button>
      <dialog ref={paper} className="dedication" aria-labelledby="letter-heading">
        <button type="button" aria-label="Close note" onClick={() => paper.current?.close()}>
          <X size={20} />
        </button>
        <div className="wax">
          <Flower2 aria-hidden />
        </div>
        <h2 id="letter-heading">
          Dear <em>you,</em>
        </h2>
        <p>
          I made Trifena for someone I love. I wanted a place for the life we talk about on long
          walks, and for the small things we forget on the way home.
        </p>
        <p>
          There had to be room for two. And a quiet corner where each of us could close the door.
        </p>
        <p>Whatever shape your life takes, I hope you find both here.</p>
        <em>May your ordinary days be dear to you.</em>
      </dialog>
    </>
  );
}

function Waterlight() {
  return (
    <div className="waterlight" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
    </div>
  );
}

// Move a small, already painted reflection. Never move the button or redraw the gradient.
function useReflection(still: boolean) {
  useEffect(() => {
    if (still) return;
    let shine: HTMLElement | null = null;
    let frame = 0;
    function rest() {
      cancelAnimationFrame(frame);
      if (shine) shine.style.opacity = '';
      shine = null;
    }
    function move(event: PointerEvent) {
      if (event.pointerType !== 'mouse') return;
      const glass = event.target instanceof Element ? event.target.closest('.waterglass') : null;
      const next = glass?.querySelector<HTMLElement>('.gleam') ?? null;
      if (next !== shine) rest();
      shine = next;
      if (!glass || !shine) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!shine) return;
        const box = glass.getBoundingClientRect();
        shine.style.transform = `translate3d(${event.clientX - box.left}px,${event.clientY - box.top}px,0)`;
        shine.style.opacity = '1';
      });
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('blur', rest);
    document.documentElement.addEventListener('pointerleave', rest);
    return () => {
      rest();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('blur', rest);
      document.documentElement.removeEventListener('pointerleave', rest);
    };
  }, [still]);
}

export function SignInScreen({
  auth,
  ready = true,
}: {
  auth: AuthAdapter;
  /** The Google window has to open in the same moment as the press, or a phone holds it back. */
  ready?: boolean;
}) {
  const [busy, wait] = useState(false);
  const [failed, fail] = useState<SignInStop>();
  const [light, change] = useState<Hour>(() =>
    matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light',
  );
  const [world, visit] = useState<World>(firstWorld);
  const [style, pick] = useState<ArtStyle>(firstStyle);
  const wish = useRef({ world, light, style });
  const [paused, pause] = useState(false);
  const reduced = useMedia('(prefers-reduced-motion: reduce)');
  const phone = useMedia('(max-width: 767px)');
  const saving = (navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
  const lowPower = !!saving || navigator.hardwareConcurrency <= 4;
  const matte = lowPower || phone;
  const still = paused || reduced || lowPower;
  useReflection(matte || still);
  useThemeSync(light, 'sage', 'linen', 'balanced', 100, true, {
    artWorld: world,
    artStyle: style,
  });
  useKeptPrints(style, world, daylight(light, false));
  // What is further down comes once the cover is there, so it never slows the cover or the button.
  const [covered, cover] = useState(false);
  useEffect(() => {
    const { world, light, style } = wish.current;
    void unroll(style, world, daylight(light, false), 3_000).then(() => cover(true));
  }, []);
  // A hand coming near is reason enough to fetch a print, except where data is counted.
  function look(choice: Choice) {
    const { world, light, style } = { ...wish.current, ...choice };
    if (!lowPower) void unroll(style, world, daylight(light, false));
  }
  // The next print is unrolled before the page turns to it, so nobody looks at an empty sky.
  async function turn(choice: Choice) {
    const now = { ...wish.current, ...choice };
    wish.current = now;
    await unroll(now.style, now.world, daylight(now.light, false));
    if (wish.current !== now) return;
    const next = () => {
      visit(now.world);
      change(now.light);
      pick(now.style);
    };
    if (still) next();
    else startTransition(next);
  }
  // A phone that puts this page to sleep behind the Google window may never say how it ended. Coming
  // back without an account means another try, not a button that stays grey.
  useEffect(() => {
    if (!busy) return;
    let timer = 0;
    const back = () => {
      clearTimeout(timer);
      if (document.visibilityState === 'visible') timer = window.setTimeout(wait, 6_000, false);
    };
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, [busy]);
  async function signIn() {
    if (busy) return;
    wait(true);
    fail(undefined);
    try {
      // What was asked for last, even if its print is still on the way.
      sample.artWorld = wish.current.world;
      sample.artStyle = wish.current.style;
      sample.themeMode = wish.current.light;
      await auth.signInWithGoogle();
    } catch (error) {
      fail(error instanceof SignInStopped ? error.why : navigator.onLine ? 'failed' : 'offline');
    } finally {
      wait(false);
    }
  }
  const threshold = (last = false) => (
    <Action disabled={busy || !ready} onClick={signIn} tone="primary">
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
          : last
            ? 'Start your space'
            : 'Continue locally'}
    </Action>
  );
  const waiting = (
    <p className="chapter-wait" role="status">
      Opening the rooms…
    </p>
  );
  const error = failed && <Problem>{reasons[failed]}</Problem>;
  return (
    <main
      className="welcome"
      data-early={covered ? undefined : ''}
      data-matte={matte}
      data-still={still}
    >
      <section className="cover" aria-label="Trifena" id="beginning">
        <ViewTransition key={style + world + light} name="landscape">
          <Landscape quiet={matte || still} warmth={0.45} />
        </ViewTransition>
        <div className="blossoms" aria-hidden="true">
          {style === 'natural' && world !== 'letter' && (
            <img src={paint(style, 'bough')} alt="" fetchPriority="low" width="960" height="640" />
          )}
          <i />
          <i />
          <i />
          <i />
        </div>
        <Waterlight />
        <header className="mast">
          <Brand />
          <nav aria-label="Explore Trifena">
            <a href="#modules">The rooms</a>
            <a href="#together">Together</a>
            <a href="#ownership">Keepsakes</a>
          </nav>
          <div className="line">
            {!reduced && !lowPower && (
              <Action
                className="art-pause"
                aria-label={paused ? 'Play artwork' : 'Pause artwork'}
                onClick={() => pause(!paused)}
              >
                {paused ? <Play size={16} /> : <Pause size={16} />}
              </Action>
            )}
            <Action disabled={busy} onClick={signIn}>
              Sign in <ArrowUpRight size={17} />
            </Action>
          </div>
        </header>
        <div className="opening">
          <div className="engraving eyebrow">
            <svg viewBox="0 0 64 22" width="64" aria-hidden="true" fill="currentColor">
              <path d="M1 17Q29 18 61 6Q37 17 1 18M26 15Q20 15 15 6Q23 7 26 15M37 13Q26 4 27 2Q36 5 37 13M48 10Q45 6 51 1Q52 8 48 10M33 15Q28 22 20 21Q25 16 33 15M46 11Q43 20 34 20Q39 13 46 11M51 10Q58 9 63 15Q56 16 51 10" />
              <circle cx="60" cy="5" r="3" />
            </svg>
            The {worlds.find(([id]) => id === world)?.[1].toLowerCase()}
          </div>
          <h1>
            Your life,
            <br />
            <em>gently held.</em>
          </h1>
          <p>
            A private home for your habits, notes, plans and memories. Keep it yours, or share a
            little with someone you love.
          </p>
          <div className="entry-actions">
            {threshold()}
            <Dedication />
          </div>
          {error}
        </div>
        <div className="cover-foot">
          <a href="#modules" className="wander">
            <ArrowDown size={19} />
            Wander inside
          </a>
          <div className="cover-studio waterglass">
            <span className="gleam" aria-hidden="true" />
            <fieldset aria-label="Art world">
              {places.map(([key, name, Icon]) => (
                <button
                  key={key}
                  type="button"
                  aria-label={name}
                  title={name}
                  aria-pressed={world === key}
                  onPointerEnter={() => look({ world: key })}
                  onClick={() => void turn({ world: key })}
                >
                  <Icon size={18} />
                  <span>{name}</span>
                </button>
              ))}
            </fieldset>
            <fieldset aria-label="Art style">
              {hands.map(([key, name, Icon]) => (
                <button
                  key={key}
                  type="button"
                  aria-label={name}
                  title={name}
                  aria-pressed={style === key}
                  onPointerEnter={() => look({ style: key })}
                  onClick={() => void turn({ style: key })}
                >
                  <Icon size={18} />
                  <span>{name}</span>
                </button>
              ))}
            </fieldset>
            <fieldset aria-label="Time of day">
              {hours.map(([key, name, Icon]) => (
                <button
                  key={key}
                  type="button"
                  aria-label={name}
                  title={name}
                  aria-pressed={light === key}
                  onPointerEnter={() => look({ light: key })}
                  onClick={() => void turn({ light: key })}
                >
                  <Icon size={18} />
                  <span>{name}</span>
                </button>
              ))}
            </fieldset>
          </div>
        </div>
      </section>
      <SafeView label="The rooms and rituals">
        {covered ? <Chapters style={style} waiting={waiting} /> : waiting}
      </SafeView>
      <section className="last-print" id="ownership" aria-labelledby="keepsake-heading">
        <Waterlight />
        <div className="chapter-pair">
          <div className="bookplate" aria-hidden="true">
            <img
              src={covered ? paint(style, 'book') : undefined}
              alt=""
              loading="lazy"
              width="672"
              height="672"
            />
          </div>
          <div className="chapter-copy">
            <p className="engraving eyebrow">Keepsakes</p>
            <h2 id="keepsake-heading">
              Yours across
              <br />
              <em>every season.</em>
            </h2>
            <p>
              Write on your phone, tablet or laptop, even offline. Your days come together when you
              reconnect.
            </p>
            <p>
              Keep a full backup, seal an encrypted archive, or print a Life Book to hold in your
              hands.
            </p>
            {threshold(true)}
            {error}
          </div>
        </div>
        <footer className="mast">
          <Brand />
          <a href="#beginning">
            Back to the sky <ArrowUp size={17} />
          </a>
        </footer>
      </section>
    </main>
  );
}
