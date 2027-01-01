import fs from 'node:fs/promises';
import path from 'node:path';
import { Hono } from 'hono';
import {
  extractPublicFirebaseConfig,
  type RuntimePublicConfigResponse,
} from '../shared/schemas/runtimeConfig.js';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * CSP tailored for live Firebase Google Sign-In (signInWithPopup + redirect fallback),
 * Cloud Firestore WebChannel/REST, optional reflection with a person's own key (including Ollama on
 * this computer), and zero-key FX APIs. Type is self-hosted, so no font service is allowed.
 */
export const CSP_HEADER = [
  "default-src 'self'",
  "script-src 'self' https://apis.google.com https://accounts.google.com https://www.gstatic.com https://*.firebaseapp.com",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: https://lh3.googleusercontent.com https://*.googleusercontent.com",
  "connect-src 'self' https://firestore.googleapis.com https://*.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://accounts.google.com https://*.firebaseio.com wss://*.firebaseio.com https://api.frankfurter.dev https://cdn.jsdelivr.net https://generativelanguage.googleapis.com https://api.openai.com https://api.anthropic.com http://127.0.0.1:* http://localhost:*",
  "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com https://apis.google.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export interface ServerAppOptions {
  clientDistDir?: string;
  env?: Record<string, string | undefined>;
}

/**
 * How long a browser may keep a file without asking. The same as in `firebase.json`. Names in
 * `assets` change with their contents. A print that is painted anew gets a new number behind it, and
 * a typeface hardly ever changes.
 */
export const CACHE_RULES: readonly (readonly [folder: string, rule: string])[] = [
  ['assets', 'public, max-age=31536000, immutable'],
  ['art', 'public, max-age=604800, stale-while-revalidate=2592000'],
  ['fonts', 'public, max-age=2592000, stale-while-revalidate=31536000'],
];

const LOCAL_SANDBOX_META_TAG = '<meta name="trifena-force-local-sandbox" content="true" />';

function injectLocalSandboxMeta(html: string): string {
  if (html.includes('</head>')) {
    return html.replace('</head>', `  ${LOCAL_SANDBOX_META_TAG}\n  </head>`);
  }
  return `${LOCAL_SANDBOX_META_TAG}${html}`;
}

export function createServerApp(options?: ServerAppOptions) {
  const clientDistDir = path.resolve(
    options?.clientDistDir ?? path.join(process.cwd(), 'dist', 'client'),
  );
  const envSource = options?.env ?? process.env;
  const forceLocalSandbox = envSource.TRIFENA_FORCE_LOCAL_SANDBOX === 'true';
  const app = new Hono();

  // Strict security headers across all responses (COOP allows Firebase Auth Google popup!)
  app.use('*', async (c, next) => {
    await next();
    c.header('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('X-Frame-Options', 'DENY');
    c.header('Referrer-Policy', 'no-referrer');
    c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    c.header('Content-Security-Policy', CSP_HEADER);
  });

  // Cloud Run health check endpoint
  app.get('/healthz', (c) =>
    c.json({
      status: 'ok',
      service: 'trifena',
      version: '2.0.0',
      runtime: process.version,
      timestamp: new Date().toISOString(),
    }),
  );

  // Runtime public web app config (allows Cloud Run env injection without rebuilding dist/client)
  app.get('/api/config', (c) => {
    const firebase = forceLocalSandbox ? null : extractPublicFirebaseConfig(envSource);
    const payload: RuntimePublicConfigResponse = {
      mode: firebase ? 'firebase' : 'local-sandbox',
      firebase,
    };
    c.header('Cache-Control', 'no-store');
    return c.json(payload);
  });

  // Reserved API namespace — 404 JSON instead of SPA HTML fallback
  app.all('/api/*', (c) =>
    c.json(
      {
        error: 'not_found',
        message: 'Unknown API route.',
      },
      404,
    ),
  );

  // Static PWA assets + SPA fallback
  app.get('*', async (c) => {
    const reqPath = c.req.path === '/' ? '/index.html' : c.req.path;
    const normalized = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
    const candidatePath = path.join(clientDistDir, normalized);

    // Guard against path traversal outside dist/client
    if (!candidatePath.startsWith(clientDistDir)) {
      return c.text('Forbidden', 403);
    }
    const isAsset = normalized.startsWith(`${path.sep}assets${path.sep}`);

    const tryServeFile = async (filePath: string) => {
      const stat = await fs.stat(filePath);
      if (!stat.isFile()) return null;
      const body = await fs.readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
      const folder = path.relative(clientDistDir, filePath).split(path.sep)[0];
      const cacheControl =
        CACHE_RULES.find(([name]) => name === folder)?.[1] ?? 'no-cache, must-revalidate';
      const responseBody =
        forceLocalSandbox && path.basename(filePath).toLowerCase() === 'index.html'
          ? Buffer.from(injectLocalSandboxMeta(body.toString('utf-8')), 'utf-8')
          : body;

      return new Response(responseBody, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Cache-Control': cacheControl,
        },
      });
    };

    try {
      const fileResponse = await tryServeFile(candidatePath);
      if (fileResponse) return fileResponse;
    } catch {
      // Fall through to SPA index.html
    }
    // A page in place of a missing script would be kept as that script for a year.
    if (isAsset) return c.text('Not found', 404, { 'Cache-Control': 'no-store' });

    try {
      const indexResponse = await tryServeFile(path.join(clientDistDir, 'index.html'));
      if (indexResponse) return indexResponse;
    } catch {
      // dist/client not yet built
    }

    return c.text('Trifena client bundle not found. Run `npm run build` first.', 503);
  });

  return app;
}
