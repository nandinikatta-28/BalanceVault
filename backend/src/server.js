import { createApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { redis } from './lib/redis.js';

const app = createApp({ prisma, redis, config: env });
const server = app.listen(env.PORT, '0.0.0.0', () => {
  console.log(JSON.stringify({ level: 'info', event: 'server_started', port: env.PORT }));
});

async function shutdown(signal) {
  console.log(JSON.stringify({ level: 'info', event: 'server_shutdown', signal }));
  server.close(async () => {
    await Promise.allSettled([prisma.$disconnect(), redis.quit()]);
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));