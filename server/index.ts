import Fastify from 'fastify';
import fastifyStatic from '@fastify/static';
import { createReadStream } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Engine } from './engine.js';
export async function createApp(options: { dataDir?: string; cacheDir?: string; configFile?: string; clientDir?: string; start?: boolean } = {}) {
  const root = process.cwd();
  const dataDir = resolve(options.dataDir ?? process.env.HALO_DATA_DIR ?? join(root, 'data'));
  const cacheDir = resolve(options.cacheDir ?? process.env.HALO_CACHE_DIR ?? join(root, '.runtime'));
  const engine = new Engine(dataDir, cacheDir, resolve(options.configFile ?? process.env.HALO_CONFIG ?? join(dataDir, 'config.yaml')));
  const app = Fastify({ logger: false, bodyLimit: 1024 });
  let heartbeat = Date.now();
  app.addHook('onRequest', async (request, reply) => {
    const host = request.hostname;
    if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) return reply.code(403).send({ error: 'Local access only' });
  });
  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff'); reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'");
  });
  app.get('/api/state', async (_req, reply) => { reply.header('Cache-Control', 'no-store'); return engine.state(); });
  app.get('/api/health', async () => ({ ok: true, configurationValid: !engine.errors.length, heartbeatAgeSeconds: Math.max(0, (Date.now() - heartbeat) / 1000), uptime: process.uptime() }));
  app.post('/api/heartbeat', async (request, reply) => {
    if (request.headers.origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(request.headers.origin)) return reply.code(403).send();
    heartbeat = Date.now(); return { ok: true };
  });
  app.get<{ Params: { file: string } }>('/api/photos/:file', async (request, reply) => {
    const match = /^([a-f0-9]{24})\.jpg$/.exec(request.params.file);
    const file = match ? engine.photos.file(match[1]) : null;
    if (!file) return reply.code(404).send({ error: 'Photo not found' });
    reply.type('image/jpeg').header('Cache-Control', 'public, max-age=31536000, immutable');
    return reply.send(createReadStream(file));
  });
  await app.register(fastifyStatic, { root: options.clientDir ?? fileURLToPath(new URL('../client', import.meta.url)), index: ['index.html'] });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'Not found' }));
  app.addHook('onClose', async () => { engine.stop(); });
  if (options.start !== false) await engine.start();
  return { app, engine };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { app } = await createApp();
  const port = Number(process.env.HALO_PORT ?? '8787');
  await app.listen({ host: '127.0.0.1', port });
  console.log(`HALO http://127.0.0.1:${port}`);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => { void app.close().then(() => process.exit(0)); });
}
