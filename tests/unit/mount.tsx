import type { MemoryDocuments } from '@adapters/memory/documents';
import { Spaces } from '@core/connections/Spaces';
import { base, type Change } from '@core/data/documents';
import { LocalDocuments } from '@core/data/local';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { BaseDocument, UserPreferences, UserProfile } from '@shared/schemas/base';
import { UserPreferencesSchema } from '@shared/schemas/base';
import { act, render } from '@testing-library/react';
import type { ReactNode } from 'react';

const quiet = { status: () => {}, refused: () => {} };
/** A document put straight into the store, as another device would have left it. */
export const stored = (path: string, data: BaseDocument): Change => ({ path, data });
export const settle = (ms = 30) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

/** A device with the real space around a view, over a store that lives in memory. */
export async function device(
  server: MemoryDocuments,
  {
    uid = 'me',
    settings = {},
    currency = 'EUR',
    route = '/p/money',
    likes = {},
  }: {
    uid?: string;
    settings?: Record<string, Record<string, unknown>>;
    currency?: string;
    route?: string;
    likes?: Partial<UserPreferences>;
  } = {},
) {
  const repo = new LocalDocuments(uid, Promise.resolve(server), quiet);
  const profile = {
    ...base(uid),
    uid,
    displayName: uid,
    timezone: 'Europe/Berlin',
    displayCurrency: currency,
  } as unknown as UserProfile;
  const preferences: UserPreferences = UserPreferencesSchema.parse({
    ...base(uid),
    uid,
    ...likes,
  });
  const registry = createDefaultPluginRegistry();
  const configs = registry.getAll().map(({ id }, navOrder) => ({
    ...base(id),
    pluginId: id,
    enabled: true,
    navOrder,
    settings: settings[id] ?? {},
  }));
  const went: string[] = [];
  const wrap = (children: ReactNode) => (
    <Spaces
      repo={repo}
      profile={profile}
      preferences={preferences}
      weekStart="monday"
      configs={configs}
      route={route}
      registry={registry}
      navigate={(to: string) => went.push(to)}
      updateModuleSettings={async () => undefined}
    >
      {() => children}
    </Spaces>
  );
  return {
    repo,
    went,
    async show(view: ReactNode) {
      const shown = render(wrap(view));
      await settle();
      return shown;
    },
    close: () => repo.close(false),
  };
}
