import { useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { SwitchRow } from '../../design-system/Switch';
import { allMeasures, measures as catalog, type Feature, nameOf, type Prefs } from './prefs';
import { title } from './words';

function Names({
  label,
  what,
  names,
  set,
}: {
  label: string;
  what: string;
  names: string[];
  set: (next: string[]) => void;
}) {
  return (
    <fieldset className="record-block">
      <legend className="eyebrow">{label}</legend>
      <div className="chips">
        {names.map((n) => (
          <Action
            key={n}
            aria-label={`Remove ${title(n)}`}
            onClick={() => set(names.filter((x) => x !== n))}
          >
            {title(n)} <span aria-hidden="true">×</span>
          </Action>
        ))}
      </div>
      <QuickAdd
        label={`Another ${what}`}
        placeholder={`Another ${what}`}
        maxLength={40}
        add={(text) => {
          const name = nameOf(text);
          if (name && !names.some((n) => n.toLowerCase() === name.toLowerCase()))
            set([...names, name].slice(0, 24));
        }}
      />
    </fieldset>
  );
}
/** One's own cups, names and measures. Taking a name off the list leaves every earlier day alone. */
export function Setup({
  prefs,
  feature,
  save,
  close,
}: {
  prefs: Prefs;
  feature: (key: Feature) => boolean;
  save: (next: Partial<Prefs>) => void;
  close: () => void;
}) {
  const [draft, set] = useState(prefs);
  const [cups, pour] = useState(prefs.cups.join(', '));
  const [aim, aimFor] = useState(prefs.aim ? String(prefs.aim / 60) : '');
  const [rest, pause] = useState(String(prefs.rest));
  const [problem, fail] = useState('');
  const change = (next: Partial<Prefs>) => set({ ...draft, ...next });
  function submit() {
    const sizes = cups
      .split(/[,;\s]+/)
      .filter(Boolean)
      .map(Number);
    if (!sizes.length || sizes.some((n) => !(Number.isInteger(n) && n >= 20 && n <= 3000)))
      return fail('Cup sizes are whole numbers from 20 to 3000 ml, such as 250, 500.');
    const minutes = aim.trim() ? Math.round(Number(aim.replace(',', '.')) * 60) : undefined;
    if (minutes !== undefined && !(minutes >= 60 && minutes <= 960))
      return fail('An aim for sleep is a number of hours from 1 to 16.');
    const seconds = Math.round(Number(rest));
    if (!(seconds >= 0 && seconds <= 600)) return fail('The rest is 0 to 600 seconds.');
    save({ ...draft, cups: sizes.slice(0, 4), rest: seconds, aim: minutes });
    close();
  }
  return (
    <Sheet stowable title="Your own names and sizes" close={close}>
      <div className="stack">
        {feature('hydration') && (
          <>
            <label className="field">
              Cup sizes in ml, the usual one first
              <input inputMode="numeric" value={cups} onChange={(e) => pour(e.target.value)} />
            </label>
            <SwitchRow
              title="Show water in cups"
              note="Counted in the first size."
              label="Show water in cups"
              checked={draft.inCups}
              set={(inCups) => change({ inCups })}
            />
          </>
        )}
        {feature('sleep') && (
          <label className="field">
            Hours of sleep you aim for (optional)
            <input
              inputMode="decimal"
              placeholder="No aim"
              value={aim}
              onChange={(e) => aimFor(e.target.value)}
            />
          </label>
        )}
        {feature('measures') && (
          <fieldset className="record-block">
            <legend className="eyebrow">What you measure</legend>
            <div className="chips">
              {allMeasures.map((m) => (
                <Action
                  key={m}
                  aria-pressed={draft.measures.includes(m)}
                  onClick={() =>
                    change({
                      measures: allMeasures.filter((x) =>
                        x === m ? !draft.measures.includes(m) : draft.measures.includes(x),
                      ),
                    })
                  }
                >
                  {catalog[m].label}
                </Action>
              ))}
            </div>
          </fieldset>
        )}
        <Names
          label="Kinds of movement"
          what="kind"
          names={draft.kinds}
          set={(kinds) => change({ kinds })}
        />
        {feature('care') && (
          <>
            <Names
              label="Factors"
              what="factor"
              names={draft.factors}
              set={(factors) => change({ factors })}
            />
            <Names
              label="Symptoms"
              what="symptom"
              names={draft.symptoms}
              set={(symptoms) => change({ symptoms })}
            />
          </>
        )}
        {feature('workouts') && (
          <label className="field">
            Rest between two sets, in seconds
            <input inputMode="numeric" value={rest} onChange={(e) => pause(e.target.value)} />
          </label>
        )}
        {problem && (
          <p className="problem" role="alert">
            {problem}
          </p>
        )}
        <div className="sheet-actions">
          <Action tone="primary" onClick={submit}>
            Save
          </Action>
          <Action tone="ghost" onClick={close}>
            Cancel
          </Action>
        </div>
      </div>
    </Sheet>
  );
}
