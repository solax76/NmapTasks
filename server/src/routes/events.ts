import type { FastifyInstance } from 'fastify';
import { scanManager, type RunUpdate } from '../nmap/runner.js';

/** Server-Sent Events: notifies the GUI of run status changes and progress. */
export async function eventRoutes(app: FastifyInstance) {
  app.get('/events', async (req, reply) => {
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 5000\n\n');
    const onUpdate = (u: RunUpdate) => res.write(`event: run\ndata: ${JSON.stringify(u)}\n\n`);
    scanManager.on('update', onUpdate);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.raw.on('close', () => {
      clearInterval(ping);
      scanManager.off('update', onUpdate);
    });
  });
}
