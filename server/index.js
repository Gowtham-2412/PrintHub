import http from 'node:http';
import env from './config/env.js';
import connectDB from './config/db.js';
import { createApp } from './app.js';
import { attachSignallingServer } from './socket/signalling.js';
import { runRetentionCleanup, startRetentionScheduler } from './services/retentionService.js';

const app = createApp();
const server = http.createServer(app);
const io = attachSignallingServer(server);

app.set('io', io);

const start = async () => {
  await connectDB();
  await runRetentionCleanup();
  startRetentionScheduler();

  server.listen(env.port, () => {
    console.log(`PrintHub server listening on port ${env.port}`);
  });
};

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
