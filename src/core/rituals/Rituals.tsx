import { useList, useSpace } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
import type { TimelineEvent } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { Empty, Tabs } from '@core/ui/Surface';
import {
  addDaysLocalDate,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { Heart, Lock, Printer, Sparkles, Unlock } from 'lucide-react';
import { useEffect, useState } from 'react';

export interface JarReceipt extends BaseDocument {
  author: string;
  authorLabel: string;
  unlockAt: number;
  unlockDate: string;
}

export interface JarNote extends JarReceipt {
  body: string;
}

interface SyncAnswer extends BaseDocument {
  author: string;
  question: string;
  prompt: string;
  body: string;
}

interface SyncReceipt extends BaseDocument {
  author: string;
  question: string;
  prompt: string;
}

const STATE_OF_US_QUESTION = 'Monthly State of Us — Joyful, Heavy & One Wish';

export default function Rituals() {
  const { space, members, select, repo, profile, registry, configs, context } = useSpace();
  const pushToast = useShellStore((s) => s.pushToast);
  const today = getTodayLocalDate(profile.timezone);
  const monthKey = `m_${today.slice(0, 7)}`;

  const [tab, setTab] = useState<'Appreciation Jar' | 'State of Us' | 'Together Chapter'>(
    'Appreciation Jar',
  );
  const [noteBody, setNoteBody] = useState('');
  const [unlockDate, setUnlockDate] = useState<string>(() => `${today.slice(0, 4)}-12-31`);

  const [joyful, setJoyful] = useState('');
  const [heavy, setHeavy] = useState('');
  const [wish, setWish] = useState('');
  const [unsealedNotes, setUnsealedNotes] = useState<Record<string, JarNote>>({});
  const [answers, setAnswers] = useState<SyncAnswer[]>([]);
  const [chapterEvents, setChapterEvents] = useState<TimelineEvent[]>([]);

  const circleId = space.circle;

  // Jar receipts hold metadata only (never body!), so everyone can see sealed counts cleanly.
  const jarReceipts = useList<JarReceipt>(
    repo,
    circleId ? `circles/${circleId}/jarReceipts` : '',
    circleId ? {} : undefined,
  );
  const receipts = useList<SyncReceipt>(
    repo,
    circleId ? `circles/${circleId}/receipts` : '',
    circleId ? { prompt: monthKey } : undefined,
  );
  const iAnswered = receipts.some((r) => r.author === profile.uid);

  // Load individual jarNote bodies ONLY for own notes or unlocked notes (100% server-clock enforced!).
  useEffect(() => {
    if (!circleId || !jarReceipts.length) {
      setUnsealedNotes({});
      return;
    }
    let alive = true;
    const now = Date.now();
    const readable = jarReceipts.filter((r) => r.author === profile.uid || r.unlockAt <= now);
    void Promise.all(
      readable.map(async (r) => {
        try {
          const doc = await repo.read<JarNote>(`circles/${circleId}/jarNotes/${r.id}`);
          return doc ? ([r.id, doc] as const) : null;
        } catch {
          return null;
        }
      }),
    ).then((pairs) => {
      if (!alive) return;
      setUnsealedNotes(
        Object.fromEntries(pairs.filter((p): p is readonly [string, JarNote] => p !== null)),
      );
    });
    return () => {
      alive = false;
    };
  }, [circleId, jarReceipts, profile.uid, repo]);

  // Load individual circle answers ONLY once this user has submitted their own (server-enforced!).
  useEffect(() => {
    if (!circleId || !iAnswered || !receipts.length) {
      setAnswers([]);
      return;
    }
    let alive = true;
    void Promise.all(
      receipts.map(async (r) => {
        try {
          return await repo.read<SyncAnswer>(`circles/${circleId}/answers/${r.id}`);
        } catch {
          return null;
        }
      }),
    ).then((rows) => {
      if (!alive) return;
      setAnswers(rows.filter((x): x is SyncAnswer => x !== null));
    });
    return () => {
      alive = false;
    };
  }, [circleId, iAnswered, receipts, repo]);

  useEffect(() => {
    if (tab !== 'Together Chapter' || !circleId) return;
    let alive = true;
    const range = { startDate: addDaysLocalDate(today, -30), endDate: today };
    const enabled = registry.getEnabledManifests(configs);
    void Promise.all(
      enabled.map(
        (m) =>
          m.timelineProvider?.projectTimeline(context(m.id), range).catch(() => []) ??
          Promise.resolve([]),
      ),
    ).then((groups) => {
      if (!alive) return;
      setChapterEvents(groups.flat().sort((a, b) => b.date.localeCompare(a.date)));
    });
    return () => {
      alive = false;
    };
  }, [tab, circleId, today, registry, configs, context]);

  if (!circleId) {
    return (
      <div className="page">
        <span className="eyebrow">Living Relational Rituals</span>
        <h1>Us · Shared Rituals</h1>
        <p className="quiet">
          Switch into a Circle to drop sealed notes into your shared Appreciation Jar, do a
          blind-reveal monthly State of Us check-in, or print a Together Chapter.
        </p>
        {members.length ? (
          <div className="split">
            {members.map((m) => (
              <section key={m.id} className="panel stack tight">
                <h2>{m.name}</h2>
                <p className="quiet">Role: {m.role}</p>
                <button
                  type="button"
                  className="action primary"
                  onClick={() => select(`circles/${m.circle}`)}
                >
                  Enter {m.name}
                </button>
              </section>
            ))}
          </div>
        ) : (
          <Empty>Create or join a Circle in Connections to unlock shared rituals.</Empty>
        )}
      </div>
    );
  }

  const now = Date.now();
  const sealed = jarReceipts.filter((n) => n.unlockAt > now);
  const unsealed = jarReceipts.filter((n) => n.unlockAt <= now);

  async function dropJarNote(e: React.FormEvent) {
    e.preventDefault();
    if (!noteBody.trim() || !circleId) return;
    const unlockMs = Date.parse(`${unlockDate}T00:00:00Z`) || Date.now() + 86400_000;
    const meta = base();
    const receipt: JarReceipt = {
      ...meta,
      author: profile.uid,
      authorLabel: profile.displayName,
      unlockAt: unlockMs,
      unlockDate,
    };
    const note: JarNote = {
      ...receipt,
      body: noteBody.trim(),
    };
    await repo.write([
      change(`circles/${circleId}/jarReceipts`, receipt),
      change(`circles/${circleId}/jarNotes`, note),
    ]);
    setNoteBody('');
    pushToast({
      message: `Dropped sealed note into the jar until ${isValidLocalDate(unlockDate) ? format(unlockDate) : unlockDate}`,
      tone: 'positive',
    });
  }

  async function submitMonthlySync(e: React.FormEvent) {
    e.preventDefault();
    if (!circleId || (!joyful.trim() && !heavy.trim() && !wish.trim())) return;
    const body = [
      joyful.trim() ? `Joyful: ${joyful.trim()}` : '',
      heavy.trim() ? `Heavy: ${heavy.trim()}` : '',
      wish.trim() ? `Wish for next month: ${wish.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
    const id = `${monthKey}_${profile.uid}`;
    const receipt: SyncReceipt = {
      ...base(id),
      author: profile.uid,
      question: STATE_OF_US_QUESTION,
      prompt: monthKey,
    };
    const answer: SyncAnswer = {
      ...base(id),
      author: profile.uid,
      question: STATE_OF_US_QUESTION,
      prompt: monthKey,
      body,
    };
    await repo.write([
      change(`circles/${circleId}/receipts`, receipt),
      change(`circles/${circleId}/answers`, answer),
    ]);
    pushToast({ message: 'Monthly State of Us saved — answers unsealed!', tone: 'positive' });
  }

  return (
    <div className="page">
      <span className="eyebrow">{space.title} · Living Relational Rituals</span>
      <h1>Us · Shared Rituals</h1>
      <Tabs
        values={['Appreciation Jar', 'State of Us', 'Together Chapter'] as const}
        value={tab}
        set={setTab}
      />

      {tab === 'Appreciation Jar' && (
        <div className="stack">
          <form className="panel stack" onSubmit={(e) => void dropJarNote(e)}>
            <h2>Drop a sealed appreciation note</h2>
            <p className="quiet">
              Locked on the server clock until Opening Day — neither partner can peek at each
              other’s sealed notes early.
            </p>
            <label className="field">
              One thing you appreciated today
              <textarea
                required
                maxLength={500}
                placeholder="Thank you for making tea before the morning commute…"
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
              />
            </label>
            <div className="line">
              <label className="field grow">
                Opening Day
                <input
                  type="date"
                  value={unlockDate}
                  onChange={(e) => setUnlockDate(e.target.value)}
                />
              </label>
              <button type="submit" className="action primary" disabled={!noteBody.trim()}>
                <Heart size={15} aria-hidden="true" /> Drop in jar
              </button>
            </div>
          </form>

          <div className="stats">
            <div className="stat">
              <span>Sealed notes waiting</span>
              <strong>{sealed.length}</strong>
            </div>
            <div className="stat">
              <span>Unsealed memories</span>
              <strong>{unsealed.length}</strong>
            </div>
          </div>

          {unsealed.length > 0 && (
            <section className="panel stack tight">
              <div className="line">
                <Unlock size={16} aria-hidden="true" />
                <h2>Unsealed Notes</h2>
              </div>
              {unsealed.map((n) => (
                <article key={n.id} className="rule py-2">
                  <p>{unsealedNotes[n.id]?.body ?? 'Opening…'}</p>
                  <span className="quiet">
                    — {n.authorLabel} · opened{' '}
                    {isValidLocalDate(n.unlockDate) ? format(n.unlockDate) : n.unlockDate}
                  </span>
                </article>
              ))}
            </section>
          )}

          {sealed.length > 0 && (
            <section className="panel stack tight">
              <div className="line">
                <Lock size={16} aria-hidden="true" />
                <h2>Waiting for Opening Day</h2>
              </div>
              {sealed.map((n) => (
                <div key={n.id} className="line rule">
                  <span className="grow">
                    <strong>
                      {n.author === profile.uid
                        ? (unsealedNotes[n.id]?.body ?? 'Your sealed note')
                        : 'Sealed note from your circle'}
                    </strong>
                    <span className="block quiet">
                      {n.authorLabel} · unlocks{' '}
                      {isValidLocalDate(n.unlockDate) ? format(n.unlockDate) : n.unlockDate}
                    </span>
                  </span>
                  <span className="pill accent">Sealed</span>
                </div>
              ))}
            </section>
          )}
        </div>
      )}

      {tab === 'State of Us' && (
        <div className="stack">
          <section className="panel stack">
            <div className="line">
              <Sparkles size={16} aria-hidden="true" />
              <h2 className="grow">Monthly Blind-Reveal Check-In ({today.slice(0, 7)})</h2>
              <span className="pill tabular-nums">{receipts.length} answered</span>
            </div>
            <p className="quiet">
              Both people answer independently first. Answers stay server-locked until you have
              submitted yours — zero anchoring, pure honesty.
            </p>
            {!iAnswered ? (
              <form className="stack" onSubmit={(e) => void submitMonthlySync(e)}>
                <label className="field">
                  1. What felt joyful or grounding between us this month?
                  <textarea
                    value={joyful}
                    onChange={(e) => setJoyful(e.target.value)}
                    placeholder="Moments you want to remember…"
                  />
                </label>
                <label className="field">
                  2. What felt heavy or stretched?
                  <textarea
                    value={heavy}
                    onChange={(e) => setHeavy(e.target.value)}
                    placeholder="Honest, gentle check-in…"
                  />
                </label>
                <label className="field">
                  3. One small wish for next month
                  <textarea
                    value={wish}
                    onChange={(e) => setWish(e.target.value)}
                    placeholder="A walk, a date night, a calmer week…"
                  />
                </label>
                <button
                  type="submit"
                  className="action primary"
                  disabled={!joyful.trim() && !heavy.trim() && !wish.trim()}
                >
                  Seal my reflection &amp; reveal
                </button>
              </form>
            ) : (
              <div className="stack">
                {answers.map((a) => (
                  <article key={a.id} className="panel stack tight">
                    <span className="eyebrow">
                      {a.author === profile.uid ? profile.displayName : 'Circle member'}
                    </span>
                    <p className="whitespace-pre-wrap">{a.body}</p>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'Together Chapter' && (
        <div className="stack">
          <div className="line">
            <h2 className="grow">Last 30 Days in {space.title}</h2>
            <button type="button" className="action tonal" onClick={() => window.print()}>
              <Printer size={15} aria-hidden="true" /> Print chapter
            </button>
          </div>
          {chapterEvents.length ? (
            <div className="panel stack tight">
              {chapterEvents.map((ev) => (
                <div key={ev.id} className="line rule">
                  <span className="quiet tabular-nums w-24 shrink-0">{ev.date}</span>
                  <span className="grow">
                    <strong>{ev.title}</strong>
                    {ev.subtitle && <span className="block quiet">{ev.subtitle}</span>}
                  </span>
                  <span className="pill">{ev.pluginId}</span>
                </div>
              ))}
            </div>
          ) : (
            <Empty>
              Shared moments across your enabled circle modules gather here into a calm chapter.
            </Empty>
          )}
        </div>
      )}
    </div>
  );
}
