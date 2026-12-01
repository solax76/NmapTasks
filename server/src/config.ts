import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function int(name: string, def: number): number {
  const v = process.env[name];
  const n = v ? Number.parseInt(v, 10) : NaN;
  return Number.isFinite(n) ? n : def;
}

const dataDir = path.resolve(process.env.DATA_DIR ?? path.join(process.cwd(), 'data'));
try {
  fs.mkdirSync(path.join(dataDir, 'scans'), { recursive: true });
  fs.accessSync(dataDir, fs.constants.W_OK);
} catch (err) {
  const code = (err as NodeJS.ErrnoException).code;
  if (code === 'EACCES' || code === 'EPERM') {
    const uid = process.getuid?.();
    console.error(
      `Data folder ${dataDir} is not writable by the current user` + (uid !== undefined ? ` (uid ${uid})` : '') + '.\n' +
        `With Docker, run on the host: sudo chown -R ${uid ?? 1000}:${uid ?? 1000} data`,
    );
    process.exit(1);
  }
  throw err;
}

function loadSecret(): string {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const file = path.join(dataDir, '.jwt-secret');
  if (fs.existsSync(file)) return fs.readFileSync(file, 'utf8').trim();
  const secret = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

export const config = {
  port: int('PORT', 8080),
  host: process.env.HOST ?? '0.0.0.0',
  dataDir,
  scansDir: path.join(dataDir, 'scans'),
  dbPath: path.join(dataDir, 'nmap-tasks.db'),
  nmapPath: process.env.NMAP_PATH ?? 'nmap',
  /** nmap binary without capabilities, used when the main one cannot be executed */
  nmapFallbackPath: process.env.NMAP_FALLBACK_PATH || null,
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPassword: process.env.ADMIN_PASSWORD || '',
  jwtSecret: loadSecret(),
  maxConcurrentScans: Math.max(1, int('MAX_CONCURRENT_SCANS', 2)),
  minCidrPrefix: int('MIN_CIDR_PREFIX', 16),
  webDist: process.env.WEB_DIST ?? path.resolve(process.cwd(), '../web/dist'),
  secureCookie: process.env.SECURE_COOKIE === 'true',
};
