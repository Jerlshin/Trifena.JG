import { type Canon, safeAddress } from './engine';

const older = (name: string) => {
  try {
    return localStorage.getItem(`trifena.${name}`) ?? '';
  } catch {
    return '';
  }
};
export interface Ways {
  canon: Canon;
  translation: string;
  /** The address of a Bible app, with places for book, chapter and verse. */
  app: string;
}
/** What this person chose. Earlier choices stood on one device only and count until a new one. */
export function waysOf(settings: Record<string, unknown> | undefined): Ways {
  const { canon, translation, app } = settings ?? {};
  return {
    canon: (canon ?? Number(older('canon'))) === 66 ? 66 : 73,
    translation: typeof translation === 'string' ? translation : older('translation'),
    app: typeof app === 'string' && safeAddress(app.replace(/\{\w+\}/g, '1')) ? app : '',
  };
}
