import { serve } from '@hono/node-server';
import { createServerApp } from './app.js';

const hostname = process.env.HOST ?? '0.0.0.0';
const port = Number(process.env.PORT ?? 8080);

const app = createServerApp();

const server = serve(
  {
    fetch: app.fetch,
    hostname,
    port,
  },
  (info) => {
    console.log(
      `[trifena] listening on http://${info.address}:${info.port} (Node ${process.version})`,
    );
  },
);

const shutdown = (signal: string) => {
  console.log(`[trifena] received ${signal}, shutting down cleanly…`);
  server.close(() => {
    process.exit(0);
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
