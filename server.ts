import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const ROOT_DIR = process.cwd();
const AUTH_STORE_PATH = path.resolve(ROOT_DIR, '.admin-auth.json');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 10;
const RATE_WINDOW_MS = 5 * 60 * 1000;

interface StoredAdminCredential {
  salt: string;
  hash: string;
  updatedAt: string;
}

interface SessionEntry {
  expiresAt: number;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const sessions = new Map<string, SessionEntry>();
const rateBuckets = new Map<string, RateBucket>();

function ensurePathWithinRoot(filePath: string): string {
  const resolved = path.resolve(filePath);
  const boundary = ROOT_DIR.endsWith(path.sep) ? ROOT_DIR : `${ROOT_DIR}${path.sep}`;
  if (!resolved.startsWith(boundary)) {
    throw new Error('Invalid credential store path.');
  }
  return resolved;
}

function getEnvPasscode(): string {
  const raw = process.env.ADMIN_PASSCODE;
  return typeof raw === 'string' ? raw.trim() : '';
}

function readStoredCredential(): StoredAdminCredential | null {
  try {
    const safePath = ensurePathWithinRoot(AUTH_STORE_PATH);
    if (!fs.existsSync(safePath)) return null;
    const raw = fs.readFileSync(safePath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAdminCredential>;
    if (
      typeof parsed.salt === 'string' &&
      typeof parsed.hash === 'string' &&
      parsed.salt.length >= 16 &&
      parsed.hash.length >= 64
    ) {
      return {
        salt: parsed.salt,
        hash: parsed.hash,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredCredential(password: string): void {
  const safePath = ensurePathWithinRoot(AUTH_STORE_PATH);
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  const record: StoredAdminCredential = {
    salt,
    hash: derived,
    updatedAt: new Date().toISOString(),
  };
  const tmpPath = `${safePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(record, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, safePath);
}

function verifyPasswordAgainstStored(password: string, cred: StoredAdminCredential): boolean {
  try {
    const expected = Buffer.from(cred.hash, 'hex');
    const actual = crypto.scryptSync(password, cred.salt, expected.length);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function verifyPasswordAgainstEnv(password: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

function verifyAdminPassword(password: string): boolean {
  const envPasscode = getEnvPasscode();
  if (envPasscode) {
    return verifyPasswordAgainstEnv(password, envPasscode);
  }
  const stored = readStoredCredential();
  if (!stored) return false;
  return verifyPasswordAgainstStored(password, stored);
}

function pruneExpiredSessions(): void {
  const now = Date.now();
  for (const [token, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) {
      sessions.delete(token);
    }
  }
}

function issueSessionToken(): { token: string; expiresAt: number } {
  pruneExpiredSessions();
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + SESSION_TTL_MS;
  sessions.set(token, { expiresAt });
  return { token, expiresAt };
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

function isTokenValid(token: string | null): boolean {
  if (!token) return false;
  const entry = sessions.get(token);
  if (!entry) return false;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function checkRateLimit(req: Request, res: Response): boolean {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const existing = rateBuckets.get(key);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (existing.count >= MAX_LOGIN_ATTEMPTS) {
    res.status(429).json({
      error: 'Too many attempts. Please wait a few minutes before trying again.',
    });
    return false;
  }
  existing.count += 1;
  return true;
}

function clearRateLimit(req: Request): void {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  rateBuckets.delete(key);
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!isTokenValid(token)) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  next();
}

function isValidPasswordInput(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 8 && value.length <= 128;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use('/api', express.json({ limit: '16kb' }));

  app.get('/api/admin/status', (req: Request, res: Response) => {
    const envOverride = Boolean(getEnvPasscode());
    const configured = envOverride || readStoredCredential() !== null;
    const authenticated = isTokenValid(extractBearerToken(req));
    res.json({ configured, envOverride, authenticated });
  });

  app.post('/api/admin/setup', (req: Request, res: Response) => {
    if (!checkRateLimit(req, res)) return;
    if (getEnvPasscode()) {
      res.status(403).json({
        error: 'Admin passcode is managed via server environment configuration.',
      });
      return;
    }
    if (readStoredCredential() !== null) {
      res.status(409).json({
        error: 'Admin password has already been configured. Please sign in.',
      });
      return;
    }
    const password = (req.body as { password?: unknown } | undefined)?.password;
    if (!isValidPasswordInput(password)) {
      res.status(400).json({
        error: 'Password must be between 8 and 128 characters.',
      });
      return;
    }
    try {
      writeStoredCredential(password);
      clearRateLimit(req);
      const session = issueSessionToken();
      res.status(201).json({
        token: session.token,
        expiresAt: session.expiresAt,
        configured: true,
        envOverride: false,
      });
    } catch {
      res.status(500).json({ error: 'Could not save admin password.' });
    }
  });

  app.post('/api/admin/login', (req: Request, res: Response) => {
    if (!checkRateLimit(req, res)) return;
    const envOverride = Boolean(getEnvPasscode());
    const configured = envOverride || readStoredCredential() !== null;
    if (!configured) {
      res.status(409).json({
        error: 'Admin password is not configured yet. Complete first-time setup.',
      });
      return;
    }
    const password = (req.body as { password?: unknown } | undefined)?.password;
    if (typeof password !== 'string' || password.length === 0 || password.length > 128) {
      res.status(400).json({ error: 'Enter your admin password.' });
      return;
    }
    if (!verifyAdminPassword(password)) {
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }
    clearRateLimit(req);
    const session = issueSessionToken();
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      configured: true,
      envOverride,
    });
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      sessions.delete(token);
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/change-password', requireAdmin, (req: Request, res: Response) => {
    if (getEnvPasscode()) {
      res.status(403).json({
        error: 'Admin passcode is controlled by server secrets and cannot be changed here.',
      });
      return;
    }
    const body = (req.body as { currentPassword?: unknown; newPassword?: unknown } | undefined) || {};
    if (typeof body.currentPassword !== 'string' || body.currentPassword.length === 0) {
      res.status(400).json({ error: 'Enter your current admin password.' });
      return;
    }
    if (!isValidPasswordInput(body.newPassword)) {
      res.status(400).json({ error: 'New password must be between 8 and 128 characters.' });
      return;
    }
    if (!verifyAdminPassword(body.currentPassword)) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }
    try {
      writeStoredCredential(body.newPassword);
      // Invalidate all other sessions except the new token issued here
      sessions.clear();
      const session = issueSessionToken();
      res.json({ token: session.token, expiresAt: session.expiresAt, ok: true });
    } catch {
      res.status(500).json({ error: 'Could not update admin password.' });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (IS_PROD) {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    const indexHtml = path.resolve(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get(/.*/, (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output missing. Run npm run build.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`StockLedger server listening on http://localhost:${PORT}`);
  });
}

void startServer();
