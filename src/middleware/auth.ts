import type { Request, Response, NextFunction } from 'express';
import { and, eq, gt } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { sessions } from '../db/schema.ts';
import { hashSessionToken } from '../lib/auth-crypto.ts';

export type UserRole = 'admin' | 'student' | 'driver';

export interface AuthSession {
  sessionId: number;
  role: UserRole;
  accountDbId: number;
  accountCode: string;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthSession;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const rawToken = header.slice('Bearer '.length).trim();
    if (!rawToken || rawToken.length < 32) {
      res.status(401).json({ error: 'Invalid session token.' });
      return;
    }

    const tokenHash = hashSessionToken(rawToken);
    const now = new Date();
    const matched = await db
      .select({
        id: sessions.id,
        role: sessions.role,
        accountDbId: sessions.accountDbId,
        accountCode: sessions.accountCode,
      })
      .from(sessions)
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1);

    if (matched.length === 0) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }

    const row = matched[0];
    req.auth = {
      sessionId: row.id,
      role: row.role as UserRole,
      accountDbId: row.accountDbId,
      accountCode: row.accountCode,
    };
    next();
  } catch (err) {
    console.error('Auth verification failed:', err);
    res.status(500).json({ error: 'Unable to verify session.' });
  }
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      next();
      return;
    }
    const rawToken = header.slice('Bearer '.length).trim();
    if (!rawToken || rawToken.length < 32) {
      next();
      return;
    }
    const tokenHash = hashSessionToken(rawToken);
    const now = new Date();
    const matched = await db
      .select({
        id: sessions.id,
        role: sessions.role,
        accountDbId: sessions.accountDbId,
        accountCode: sessions.accountCode,
      })
      .from(sessions)
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1);

    if (matched.length > 0) {
      const row = matched[0];
      req.auth = {
        sessionId: row.id,
        role: row.role as UserRole,
        accountDbId: row.accountDbId,
        accountCode: row.accountCode,
      };
    }
  } catch {
    // Ignore optional auth lookup failures so public chat continues working
  }
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({ error: 'You do not have permission to access this resource.' });
      return;
    }
    next();
  };
}
