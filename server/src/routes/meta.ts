import type { FastifyInstance } from 'fastify';
import { buildArgs, formatCommand } from '../nmap/builder.js';
import { buildContext, detectNmap, getNmapInfo } from '../nmap/nmapInfo.js';
import { DANGEROUS_CATEGORIES, OPTION_CATALOG, OPTION_GROUPS } from '../nmap/options.js';
import { PROFILES } from '../nmap/profiles.js';
import { NotFoundError } from '../errors.js';
import { isMsgKey, t, tm, type Lang, type MsgKey } from '../i18n/index.js';
import { scanConfigSchema } from './tasks.js';

function capabilities(lang: Lang) {
  const i = getNmapInfo();
  return {
    path: i.path,
    version: i.version,
    versionText: i.versionText,
    privileged: i.privileged,
    privilegeError: i.privilegeError ? tm(lang, i.privilegeError) : null,
    unavailableOptions: i.unavailableOptions,
    scriptCount: i.scripts.length,
    detectedAt: i.detectedAt,
  };
}

export async function metaRoutes(app: FastifyInstance) {
  app.get('/meta/capabilities', async (req) => capabilities(req.lang));

  app.post('/meta/capabilities/refresh', async (req) => {
    await detectNmap();
    return capabilities(req.lang);
  });

  app.get('/meta/profiles', async (req) => {
    const ctx = buildContext();
    return PROFILES.map((p) => {
      const { args, warnings } = buildArgs({ targets: '127.0.0.1', mode: 'simple', level: p.level }, ctx);
      const k = (s: string) => `profile.${p.level}.${s}` as MsgKey;
      return {
        level: p.level,
        name: t(req.lang, k('name')),
        description: t(req.lang, k('desc')),
        duration: t(req.lang, k('duration')),
        command: formatCommand('nmap', args.slice(0, -1)) + ' <target>',
        warnings: warnings.map((w) => tm(req.lang, w)),
      };
    });
  });

  app.get('/meta/options', async (req) => {
    const i = getNmapInfo();
    const tr = (key: string) => (isMsgKey(key) ? t(req.lang, key) : key);
    return {
      groups: Object.fromEntries(OPTION_GROUPS.map((g) => [g, t(req.lang, `group.${g}` as MsgKey)])),
      options: OPTION_CATALOG.filter((o) => i.availableOptions.has(o.id)).map((o) => ({
        id: o.id,
        flag: o.flag,
        label: tr(`opt.${o.id}.label`),
        description: tr(`opt.${o.id}.desc`),
        group: o.group,
        type: o.type,
        requiresRoot: !!o.requiresRoot,
        available: !o.requiresRoot || i.privileged,
        exclusive: o.exclusive ?? null,
        requires: o.requires ?? [],
        min: o.min,
        max: o.max,
        patternHint: o.hasHint ? tr(`opt.${o.id}.hint`) : undefined,
        choices: o.choices?.map((c) => ({ value: c.value, label: tr(c.label) })),
      })),
    };
  });

  // NSE script descriptions come from nmap itself and are in English
  app.get('/meta/scripts', async () => {
    const i = getNmapInfo();
    return {
      dangerousCategories: DANGEROUS_CATEGORIES,
      categories: [...i.categories.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name)),
      scripts: i.scripts.map((s) => {
        const first = s.description.split(/\n\s*\n/)[0].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
        return { name: s.name, categories: s.categories, summary: first.length > 300 ? `${first.slice(0, 297)}...` : first };
      }),
    };
  });

  app.get<{ Params: { name: string } }>('/meta/scripts/:name', async (req) => {
    const s = getNmapInfo().scripts.find((x) => x.name === req.params.name);
    if (!s) throw new NotFoundError('script.notFound');
    return s;
  });

  app.post('/meta/preview', async (req) => {
    const cfg = scanConfigSchema.parse(req.body);
    const { args, warnings } = buildArgs(cfg, buildContext());
    return { command: formatCommand('nmap', args), warnings: warnings.map((w) => tm(req.lang, w)) };
  });
}
