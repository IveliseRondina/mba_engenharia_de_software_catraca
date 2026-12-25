import { buildApp } from './app.js';

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '0.0.0.0';

async function main() {
  const app = await buildApp();
  await app.listen({ port, host });
  console.log(`[catraca] Server listening on http://${host}:${port}`);
}

main().catch((err) => {
  console.error('[catraca] Fatal error starting server:', err);
  process.exit(1);
});
