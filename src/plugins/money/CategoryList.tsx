import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { type Category, categoriesOf, groups, mergeInto, renameTo } from './categories';
import type { Group } from './engine';
import { CategoryIcon, icons } from './icons';
import type { Money } from './useMoney';

const hints: Record<Group, string> = {
  Fixed: 'The same every month, such as rent. Everything paid as a bill counts here too.',
  Everyday: 'Food, getting around, the usual.',
  Occasional: 'Trips, gifts and whatever comes up.',
};
function Editor({
  item,
  list,
  keep,
  done,
}: {
  item?: Category;
  list: Category[];
  keep: (next: Category[]) => void;
  done: () => void;
}) {
  const [name, call] = useState(item?.name ?? '');
  const [group, sort] = useState<Group>(item?.group ?? 'Everyday');
  const [icon, draw] = useState(item?.icon ?? 'dots');
  const [into, merge] = useState('');
  const text = name.trim();
  const taken = list.some((c) => c.id !== item?.id && c.name.toLowerCase() === text.toLowerCase());
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text || taken) return;
        keep(
          item
            ? renameTo(list, item.id, text).map((c) =>
                c.id === item.id ? { ...c, group, icon } : c,
              )
            : [...list, { id: crypto.randomUUID().slice(0, 12), name: text, icon, group }],
        );
        done();
      }}
    >
      <label className="field">
        Name
        <input required maxLength={40} value={name} onChange={(e) => call(e.target.value)} />
        {taken && <span className="quiet">There is a category with this name already.</span>}
      </label>
      <label className="field">
        Group
        <select value={group} onChange={(e) => sort(e.target.value as Group)}>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <span className="quiet">{hints[group]}</span>
      </label>
      <fieldset className="stack tight">
        <legend className="quiet">Drawing</legend>
        <div className="chips">
          {Object.entries(icons).map(([key, [label]]) => (
            <button
              key={key}
              type="button"
              className="action"
              aria-label={label}
              aria-pressed={icon === key}
              onClick={() => draw(key)}
            >
              <CategoryIcon name={key} />
            </button>
          ))}
        </div>
      </fieldset>
      <button type="submit" className="action primary" disabled={!text || taken}>
        {item ? 'Save category' : 'Add category'}
      </button>
      {item && list.length > 1 && (
        <fieldset className="stack tight">
          <legend className="quiet">Count it as another</legend>
          <label className="field">
            Read {item.name} as
            <select value={into} onChange={(e) => merge(e.target.value)}>
              <option value="">Choose one</option>
              {list
                .filter((c) => c.id !== item.id)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            <span className="quiet">
              Entries keep the word they were written with. Only totals read both as one.
            </span>
          </label>
          <Action
            disabled={!into}
            onClick={() => {
              keep(mergeInto(list, item.id, into));
              done();
            }}
          >
            Join them
          </Action>
        </fieldset>
      )}
    </form>
  );
}
/** Someone's own categories. They live in the module's settings, so the ledger never changes. */
export function Categories({ model, close }: { model: Money; close: () => void }) {
  const { configs, updateModuleSettings } = model;
  const settings = configs.find((c) => c.pluginId === 'money')?.settings ?? {};
  const list = categoriesOf(settings);
  const [editing, edit] = useState<Category | 'new'>();
  const keep = (categories: Category[]) =>
    void updateModuleSettings?.('money', { ...settings, categories });
  if (editing)
    return (
      <Sheet
        title={editing === 'new' ? 'New category' : `Edit ${editing.name}`}
        close={() => edit(undefined)}
      >
        <Editor
          item={editing === 'new' ? undefined : editing}
          list={list}
          keep={keep}
          done={() => edit(undefined)}
        />
      </Sheet>
    );
  return (
    <Sheet title="Categories" close={close}>
      {groups.map((g) => (
        <section key={g} aria-label={g} className="stack tight">
          <h3 className="eyebrow">{g}</h3>
          <p className="quiet">{hints[g]}</p>
          <ul className="entries">
            {list
              .filter((c) => c.group === g)
              .map((c) => (
                <li className="entry" key={c.id}>
                  <CategoryIcon name={c.icon} />
                  <button type="button" className="entry-name" onClick={() => edit(c)}>
                    <strong>{c.name}</strong>
                    {c.reads?.length ? <small>also {c.reads.join(', ')}</small> : null}
                  </button>
                </li>
              ))}
          </ul>
        </section>
      ))}
      <div className="sheet-actions">
        <Action tone="primary" onClick={() => edit('new')}>
          New category
        </Action>
      </div>
    </Sheet>
  );
}
