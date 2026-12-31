import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { appAddress, safeAddress } from './engine';
import { CanonChoice, Translation } from './Keep';
import type { Desk } from './store';

/** Which books, which translation, and where a passage opens. All of it follows the person. */
export function Options({ model }: { model: Desk }) {
  const { ways, choose } = model;
  const [translation, tag] = useState(ways.translation);
  const [app, open] = useState(ways.app);
  const typed = app.trim();
  const known = !typed || safeAddress(typed.replace(/\{\w+\}/g, '1'));
  const sample = appAddress(typed, {
    book: 'LUK',
    chapter: 9,
    verse: 1,
    toChapter: 9,
    toVerse: 1,
  });
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!known) return;
        choose({ translation: translation.trim(), app: typed });
        model.tell({ ok: true, uri: '', label: 'Your choices are kept' });
      }}
    >
      <h3 className="eyebrow">Which books</h3>
      <CanonChoice model={model} />
      <Translation value={translation} set={tag} />
      <label className="field">
        Address of your Bible app
        <input
          type="text"
          inputMode="url"
          maxLength={300}
          placeholder="https://…/{book}/{chapter}/{verse}"
          value={app}
          onChange={(e) => open(e.target.value)}
        />
      </label>
      <p className="quiet" aria-live="polite">
        {!known
          ? 'Please use an address that begins with https:// or with the name of an app.'
          : sample
            ? `Luke 9 opens ${sample}`
            : 'Write {book}, {chapter} and {verse} where they belong, or {code} for a short code such as LUK. Trifena opens the address and fetches nothing from it.'}
      </p>
      <Action type="submit" tone="tonal" className="start" disabled={!known}>
        Keep these choices
      </Action>
    </form>
  );
}
