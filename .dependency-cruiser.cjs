/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'design-system-is-independent',
      severity: 'error',
      from: { path: '^src/design-system/' },
      to: { path: '^src/(?!design-system/)' },
    },
    {
      name: 'controls-come-from-the-design-system',
      comment:
        'Switches are drawn once. Import Switch or SwitchRow from src/design-system instead of the primitive.',
      severity: 'error',
      from: { path: '^src/', pathNot: '^src/design-system/' },
      to: { path: '^node_modules/@radix-ui/react-(?:switch|checkbox|select|dropdown-menu|popover)' },
    },
    {
      name: 'design-system-has-no-other-door',
      comment: 'The old forwarding files are gone. Import primitives from src/design-system directly.',
      severity: 'error',
      from: {
        path: '^src/',
        pathNot: '^src/design-system/',
      },
      to: { path: '^src/core/(?:charts/|ui/(?:Surface|Figures|Primitives|Switch)\\.tsx?$)' },
    },
    {
      name: 'no-firebase-outside-firestore-adapter',
      comment:
        'Only src/adapters/firestore/ may import firebase/* SDK modules to guarantee database portability.',
      severity: 'error',
      from: {
        path: '^(src|shared|server)/',
        pathNot: '^src/adapters/firestore/',
      },
      to: {
        path: '^node_modules/(?:@firebase/|firebase(?:/|$))',
      },
    },
    {
      name: 'no-cross-plugin-imports',
      comment:
        'Plugins MUST NEVER directly import another plugin. Communicate strictly via Core Shell registry contracts.',
      severity: 'error',
      from: {
        path: '^src/plugins/([^/]+)/',
      },
      to: {
        path: '^src/plugins/([^/]+)/',
        pathNot: '^src/plugins/$1/',
      },
    },
    {
      name: 'no-shared-importing-src-or-server',
      comment: 'shared/ must remain pure isomorphic code independent of browser UI or Node server.',
      severity: 'error',
      from: {
        path: '^shared/',
      },
      to: {
        path: '^(src|server)/',
      },
    },
    {
      name: 'no-circular',
      severity: 'error',
      comment: 'Disallow circular module dependencies.',
      from: {},
      to: {
        circular: true,
      },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    tsConfig: {
      fileName: 'tsconfig.json',
    },
    tsPreCompilationDeps: true,
  },
};
