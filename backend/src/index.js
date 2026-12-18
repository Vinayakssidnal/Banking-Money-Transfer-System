import { createApp } from './app.js';

const PORT = Number(process.env.PORT ?? 3001);
// In production, always ensure the built-in demo accounts exist.
 // The seeder only creates missing demo identities and never resets existing accounts.
const SEED_DEMO =
  process.env.NODE_ENV === 'production' || process.env.SEED_DEMO !== 'false';

const { app, close } = await createApp({ seedDemo: SEED_DEMO });

const server = app.listen(PORT, () => {
  console.log(`VaultFlow Node.js API server listening on http://localhost:${PORT}`);
});

let isShuttingDown = false;
async function shutdown() {
  if (isShuttingDown) return;
  isShuttingDown = true;

  server.close(async (err) => {
    try {
      await close();
      process.exit(err ? 1 : 0);
    } catch (closeErr) {
      console.error('Error closing PostgreSQL pool:', closeErr);
      process.exit(1);
    }
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
