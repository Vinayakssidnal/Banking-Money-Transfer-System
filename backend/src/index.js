import { createApp } from './app.js';

const PORT = Number(process.env.PORT ?? 3001);
const SEED_DEMO = process.env.SEED_DEMO !== 'false';

const { app, close } = createApp({ seedDemo: SEED_DEMO });

const server = app.listen(PORT, () => {
  console.log(`VaultFlow Node.js API server listening on http://localhost:${PORT}`);
});

function shutdown() {
  server.close(() => {
    close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
