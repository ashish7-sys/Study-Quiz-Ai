import crypto from 'node:crypto';
import type { Request } from 'express';
import { loadDb, persistDb } from './store.ts';

interface AdminSession {
  token: string;
  expiresAt: number;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const activeSessions = new Map<string, AdminSession>();

function getEnvPassword(): string {
  const val = process.env.ADMIN_PASSWORD?.trim() ?? '';
  // Ignore unmodified placeholder from .env.example if accidentally copied
  if (!val || val === 'MY_ADMIN_PASSWORD') return '';
  return val;
}

export function isConfiguredViaEnv(): boolean {
  return getEnvPassword().length > 0;
}

export function isSetupRequired(): boolean {
  if (isConfiguredViaEnv()) return false;
  const db = loadDb();
  return db.adminCredential === null;
}

function hashPasswordScrypt(password: string, saltHex: string): string {
  const derived = crypto.scryptSync(password, saltHex, 64);
  return derived.toString('hex');
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Compare against self to avoid early length timing shortcut
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * One-time atomic admin password setup when ADMIN_PASSWORD env var is not configured.
 * Locks itself once claimed.
 */
export function claimFirstRunAdminPassword(password: string): { ok: boolean; error?: string } {
  if (isConfiguredViaEnv()) {
    return { ok: false, error: 'Admin password is already managed by environment configuration.' };
  }
  const db = loadDb();
  if (db.adminCredential !== null) {
    return { ok: false, error: 'Admin password has already been claimed.' };
  }

  const trimmed = password.trim();
  if (trimmed.length < 8) {
    return { ok: false, error: 'Choose an admin password with at least 8 characters.' };
  }

  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = hashPasswordScrypt(trimmed, saltHex);

  db.adminCredential = {
    saltHex,
    hashHex,
    claimedAt: new Date().toISOString(),
  };
  persistDb(db);
  return { ok: true };
}

export function verifyAdminPassword(candidate: string): boolean {
  const envPass = getEnvPassword();
  if (envPass) {
    return safeEqualString(candidate, envPass);
  }

  const db = loadDb();
  if (!db.adminCredential) return false;
  const candidateHash = hashPasswordScrypt(candidate, db.adminCredential.saltHex);
  return safeEqualString(candidateHash, db.adminCredential.hashHex);
}

export function createAdminSession(): string {
  // Prune expired sessions
  const now = Date.now();
  for (const [key, session] of activeSessions.entries()) {
    if (session.expiresAt <= now) {
      activeSessions.delete(key);
    }
  }

  const token = crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, {
    token,
    expiresAt: now + SESSION_TTL_MS,
  });
  return token;
}

export function revokeAdminSession(token: string): void {
  activeSessions.delete(token);
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

export function isAdminAuthenticated(req: Request): boolean {
  const token = extractBearerToken(req);
  if (!token) return false;
  const session = activeSessions.get(token);
  if (!session) return false;
  if (session.expiresAt <= Date.now()) {
    activeSessions.delete(token);
    return false;
  }
  return true;
}
