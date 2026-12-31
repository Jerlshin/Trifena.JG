import { useSpace } from '@core/connections/Spaces';
import { featureEnabled } from '@core/plugins/live';
import { X } from 'lucide-react';
import { QuickAdd, SettledInput } from '../../design-system/Fields';
import { Action } from '../../design-system/Primitives';
import { SwitchRow } from '../../design-system/Switch';
import { choicesOf, feelingWords, groupNames, groups, type Time, times } from './engine';

const timeNames: Record<Time, string> = {
  morning: 'Morning',
  evening: 'Evening',
  sunday: 'Sunday',
};
function Words({
  name,
  add,
  list,
  set,
  usual,
  longest,
}: {
  name: string;
  add: string;
  list: readonly string[];
  set: (list: readonly string[]) => void;
  /** What the list was before anyone changed it. */
  usual?: readonly string[];
  longest: number;
}) {
  return (
    <section className="stack tight" aria-label={name}>
      <h4>{name}</h4>
      <div className="chips">
        {list.map((word) => (
          <Action
            key={word}
            aria-label={`Remove “${word}”`}
            onClick={() => set(list.filter((w) => w !== word))}
          >
            <span dir="auto">{word}</span> <X size={14} aria-hidden="true" />
          </Action>
        ))}
      </div>
      <QuickAdd
        label={add}
        placeholder={add}
        maxLength={longest}
        add={(word) => !list.includes(word) && set([...list, word])}
      />
      {usual && usual.join() !== list.join() && (
        <Action tone="ghost" className="start" onClick={() => set(usual)}>
          Back to the usual words
        </Action>
      )}
    </section>
  );
}
/** What belongs to this journal alone. It stands below the switches of the module. */
export function Settings() {
  const { context, updateModuleSettings } = useSpace();
  const settings = context('journal').settings ?? {};
  const choices = choicesOf(settings);
  const on = (key: string) => featureEnabled(settings, key);
  const keep = (more: Record<string, unknown>) =>
    void updateModuleSettings?.('journal', { ...settings, ...more });
  return (
    <div className="stack">
      <SwitchRow
        title="Show my journal in the palette"
        note="Pages can then be found with the search for everything, on a screen others may see. Off, they are found only in the Journal."
        label="Show my journal in the palette"
        checked={choices.palette}
        set={(palette) => keep({ palette })}
      />
      <label className="field">
        Where you find help on a heavy day
        <SettledInput
          value={choices.help}
          maxLength={200}
          placeholder="A name, a number, a place"
          commit={(help) => keep({ help })}
        />
        <small>Stands quietly at the foot of every page. Empty, nothing is shown.</small>
      </label>
      {on('questions') && (
        <details className="disclosure">
          <summary>Questions of your own</summary>
          <div className="stack">
            {times.map((time) => (
              <Words
                key={time}
                name={timeNames[time]}
                add={`Question for ${time === 'sunday' ? 'Sunday' : `the ${time}`}`}
                longest={200}
                list={choices.questions[time]}
                set={(list) => keep({ questions: { ...choices.questions, [time]: list } })}
              />
            ))}
          </div>
        </details>
      )}
      {on('feelings') && (
        <details className="disclosure">
          <summary>Words for feelings</summary>
          <div className="stack">
            {groups.map((group) => (
              <Words
                key={group}
                name={groupNames[group]}
                add={`Word for ${groupNames[group].toLowerCase()}`}
                longest={28}
                usual={feelingWords[group]}
                list={choices.words[group]}
                set={(list) => keep({ feelings: { ...choices.words, [group]: list } })}
              />
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
