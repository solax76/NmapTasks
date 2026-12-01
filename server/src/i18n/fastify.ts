import type { FastifyInstance } from 'fastify';
import { langFromHeaders, type Lang } from './index.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Language requested by the client (X-Lang or Accept-Language) */
    lang: Lang;
  }
}

export function registerLanguage(app: FastifyInstance) {
  app.decorateRequest('lang', 'en');
  app.addHook('onRequest', async (req) => {
    req.lang = langFromHeaders(req.headers['x-lang'], req.headers['accept-language']);
  });
}
