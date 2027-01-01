import type { GetManualChunk, PreRenderedChunk } from 'rollup';

/**
 * How the code is cut into files.
 *
 * A file is named after its contents, and the names it mentions are part of them. The entry and the
 * workspace mention every page, so they are renamed whenever any page changes. A page that imports
 * one of them is then renamed as well, and with it nearly everything: each small release used to
 * throw away what a device had kept and take the files of open tabs away.
 *
 * So whatever the pages of modules share with the entry or the workspace gets files of its own.
 * Those mention no page. `tests/bundle.mjs` checks that it stays this way.
 */
const packages = (names: string) => RegExp(`node_modules/(?:${names})/`);
const libraries: [file: string, modules: RegExp][] = [
  ['common', /commonjsHelpers|vite\/preload-helper|node_modules\/tslib\//],
  ['firebase-firestore', packages('(?:@firebase|firebase)/firestore')],
  ['firebase-core-auth', packages('@firebase|firebase|idb')],
  [
    'ui-primitives',
    packages(
      '@radix-ui|cmdk|aria-hidden|get-nonce|use-callback-ref|use-sidecar|react-remove-scroll|react-remove-scroll-bar|react-style-singleton',
    ),
  ],
  ['tanstack', packages('@tanstack')],
  ['schema', packages('zod')],
  ['movement', packages('motion|framer-motion|motion-dom|motion-utils|@dnd-kit|zustand')],
  ['react-vendor', packages('react|react-dom|scheduler|use-sync-external-store')],
];
type Graph = Parameters<GetManualChunk>[1];

/** Says which drawings of `lucide-react` one of our modules names, as the files they live in. */
function reader({ getModuleIds, getModuleInfo }: Graph) {
  const door = 'lucide-react/dist/esm/lucide-react.js';
  const index = [...getModuleIds()].find((id) => id.endsWith(door)) ?? '';
  const code = (id: string) => getModuleInfo(id)?.code ?? '';
  const homes = new Map<string, string>();
  for (const [, names = '', file = ''] of code(index).matchAll(
    /export \{([^}]+)\} from '\.\/([^']+)'/g,
  ))
    for (const [, name = ''] of names.matchAll(/ as (\w+)/g))
      homes.set(name, index.replace('lucide-react.js', file));
  return (id: string) =>
    [...code(id).matchAll(/import \{([^}]+)\} from ['"]lucide-react['"]/g)].flatMap(
      ([, names = '']) => names.split(',').map((n) => homes.get(n.trim().split(' ')[0] ?? '')),
    );
}
function shared(graph: Graph) {
  const { getModuleIds, getModuleInfo } = graph;
  const all = [...getModuleIds()];
  const ours = all.filter((id) => /\/(?:src|shared)\//.test(id) && !id.includes('node_modules'));
  const own = new Set(ours);
  /** Our modules that load together with `start`, so also those that load before it. */
  const together = (start: string) => {
    const seen = new Set([start]);
    for (const id of seen)
      for (const next of getModuleInfo(id)?.importedIds ?? []) if (own.has(next)) seen.add(next);
    return seen;
  };
  const from = (path: string) => together(ours.find((id) => id.endsWith(path)) ?? '');
  const first = from('/src/main.tsx');
  const workspace = from('/src/app/Workspace.tsx');
  const pages = new Set(
    ours
      .filter((id) => id.includes('/src/plugins/') && getModuleInfo(id)?.dynamicImporters.length)
      .flatMap((id) => [...together(id)]),
  );
  const files = new Map<string, string>();
  for (const id of pages) {
    if (!first.has(id) && !workspace.has(id)) continue;
    // What mentions a page stays with the entry or the workspace, which mention all of them.
    const mentions = [...together(id)].some((m) => getModuleInfo(m)?.dynamicallyImportedIds.length);
    if (!mentions) files.set(id, first.has(id) ? 'base' : 'core');
  }
  const icons = reader(graph);
  const early = new Set([...first].flatMap(icons));
  const everywhere = new Set([...workspace].flatMap(icons));
  const wanted = [...pages].flatMap(icons);
  for (const id of all) {
    if (!id.includes('/lucide-react/')) continue;
    // What draws an icon is needed from the first page on, and with it the few icons of that page.
    if (!id.includes('/icons/') || early.has(id)) files.set(id, 'base');
    // An icon that only one file uses stays with it.
    else if (everywhere.has(id) || wanted.indexOf(id) !== wanted.lastIndexOf(id))
      files.set(id, 'icons');
  }
  return files;
}

let files: Map<string, string> | undefined;
/** A build can run again in the same process, so nothing is remembered from the one before. */
export const forget = () => {
  files = undefined;
};
export const cut: GetManualChunk = (id, graph) => {
  const library = libraries.find(([, modules]) => modules.test(id));
  if (library) return library[0];
  files ??= shared(graph);
  return files.get(id);
};
export function named(chunk: PreRenderedChunk) {
  const own = chunk.moduleIds.filter((id) => id.includes('/src/plugins/'));
  // The manifests and the small files they need are part of the workspace. Named after a module,
  // they would be left out of what is kept for a start without a connection.
  const everywhere =
    ['base', 'core'].includes(chunk.name) || own.some((id) => id.endsWith('/manifest.ts'));
  const plugin = everywhere ? undefined : own[0]?.split('/src/plugins/')[1]?.split('/')[0];
  return plugin ? `assets/plugin-${plugin}-[name]-[hash].js` : 'assets/[name]-[hash].js';
}
