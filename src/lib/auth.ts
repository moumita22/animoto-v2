import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export const SESSION_COOKIE_NAME = 'admin_token';
export const INACTIVITY_TIMEOUT_MS = 40 * 60 * 1000; // 40 minutes
export const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes

export interface SessionPayload {
  userId: number;
  username: string;
  lastActive: number; // timestamp in ms
  pwSig: string; // short fingerprint of passwordHash to invalidate sessions on password change
}

export interface ResetTokenPayload {
  purpose: 'password_reset';
  userId: number;
  username: string;
  pwSig: string;
  exp: number;
}

const globalForSecret = globalThis as unknown as {
  __devSessionSecret?: string;
};

function getSecretKey(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'SESSION_SECRET environment variable (at least 16 characters) is required in production.'
    );
  }

  if (!globalForSecret.__devSessionSecret) {
    globalForSecret.__devSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForSecret.__devSessionSecret;
}

/**
 * Computes a short non-reversible fingerprint of a bcrypt passwordHash.
 * Changing the password changes this fingerprint, invalidating old sessions and reset tokens.
 */
export function getPasswordFingerprint(passwordHash: string): string {
  return crypto.createHash('sha256').update(passwordHash).digest('hex').slice(0, 16);
}

function signPayload(payloadObj: object): string {
  const payloadStr = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSecretKey())
    .update(payloadStr)
    .digest('base64url');

  return `${payloadStr}.${signature}`;
}

function verifySignedPayload<T>(token: string | null | undefined): {
  valid: boolean;
  payload?: T;
  reason?: 'missing' | 'invalid_format' | 'tampered';
} {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'missing' };
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'invalid_format' };
  }

  const [payloadStr, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSecretKey())
    .update(payloadStr)
    .digest('base64url');

  const sigBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSig);
  if (
    sigBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(sigBuffer, expectedBuffer)
  ) {
    return { valid: false, reason: 'tampered' };
  }

  try {
    const payload = JSON.parse(
      Buffer.from(payloadStr, 'base64url').toString('utf8')
    ) as T;
    return { valid: true, payload };
  } catch {
    return { valid: false, reason: 'invalid_format' };
  }
}

/**
 * Creates a cryptographically signed HMAC-SHA256 session token
 */
export function createAdminToken(user: {
  id: number;
  username: string;
  passwordHash: string;
}): string {
  const payload: SessionPayload = {
    userId: user.id,
    username: user.username,
    lastActive: Date.now(),
    pwSig: getPasswordFingerprint(user.passwordHash),
  };

  return signPayload(payload);
}

/**
 * Verifies the token signature and enforces the 40-minute inactivity window
 */
export function verifyAdminToken(token: string | null | undefined): {
  valid: boolean;
  payload?: SessionPayload;
  reason?: 'missing' | 'invalid_format' | 'tampered' | 'inactive_expired';
} {
  const verified = verifySignedPayload<SessionPayload>(token);
  if (!verified.valid || !verified.payload) {
    return { valid: false, reason: verified.reason };
  }

  const payload = verified.payload;
  if (
    typeof payload.userId !== 'number' ||
    typeof payload.username !== 'string' ||
    typeof payload.lastActive !== 'number' ||
    !Number.isFinite(payload.lastActive) ||
    typeof payload.pwSig !== 'string'
  ) {
    return { valid: false, reason: 'invalid_format' };
  }

  const idleTime = Date.now() - payload.lastActive;
  if (idleTime < 0 || idleTime > INACTIVITY_TIMEOUT_MS) {
    return { valid: false, payload, reason: 'inactive_expired' };
  }

  return { valid: true, payload };
}

/**
 * Creates a short-lived (15 min) single-use password reset token bound to the current passwordHash.
 */
export function createPasswordResetToken(user: {
  id: number;
  username: string;
  passwordHash: string;
}): string {
  const payload: ResetTokenPayload = {
    purpose: 'password_reset',
    userId: user.id,
    username: user.username,
    pwSig: getPasswordFingerprint(user.passwordHash),
    exp: Date.now() + RESET_TOKEN_TTL_MS,
  };
  return signPayload(payload);
}

/**
 * Verifies a password reset token signature and expiration.
 */
export function verifyPasswordResetToken(token: string | null | undefined): {
  valid: boolean;
  payload?: ResetTokenPayload;
  reason?: 'missing' | 'invalid_format' | 'tampered' | 'expired';
} {
  const verified = verifySignedPayload<ResetTokenPayload>(token);
  if (!verified.valid || !verified.payload) {
    return { valid: false, reason: verified.reason };
  }

  const payload = verified.payload;
  if (
    payload.purpose !== 'password_reset' ||
    typeof payload.userId !== 'number' ||
    typeof payload.username !== 'string' ||
    typeof payload.pwSig !== 'string' ||
    typeof payload.exp !== 'number' ||
    !Number.isFinite(payload.exp)
  ) {
    return { valid: false, reason: 'invalid_format' };
  }

  if (Date.now() > payload.exp) {
    return { valid: false, payload, reason: 'expired' };
  }

  return { valid: true, payload };
}

/**
 * Checks session inside Server Components (app/admin/page.tsx, etc.)
 * Also verifies the user still exists and password hasn't changed.
 */
export async function getAdminSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const result = verifyAdminToken(token);

  if (!result.valid || !result.payload) {
    return {
      authenticated: false,
      reason: result.reason,
    };
  }

  const adminUser = await prisma.adminUser.findUnique({
    where: { id: result.payload.userId },
    select: { id: true, username: true, passwordHash: true },
  });

  if (!adminUser || getPasswordFingerprint(adminUser.passwordHash) !== result.payload.pwSig) {
    return {
      authenticated: false,
      reason: 'revoked' as const,
    };
  }

  return {
    authenticated: true,
    user: {
      id: adminUser.id,
      username: adminUser.username,
    },
  };
}

/**
 * Validates request inside Route Handlers (/api/admin/*)
 * Also verifies against DB and returns a refreshed token to slide the 40-minute window forward.
 */
export async function validateAdminApiRequest(request: NextRequest): Promise<
  | { authorized: true; payload: SessionPayload; refreshedToken: string }
  | { authorized: false; errorResponse: NextResponse }
> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const result = verifyAdminToken(token);

  if (!result.valid || !result.payload) {
    const res = NextResponse.json(
      {
        error:
          result.reason === 'inactive_expired'
            ? 'Session expired due to 40 minutes of inactivity. Please log in again.'
            : 'Unauthorized',
      },
      { status: 401 }
    );
    res.cookies.delete(SESSION_COOKIE_NAME);
    return { authorized: false, errorResponse: res };
  }

  const adminUser = await prisma.adminUser.findUnique({
    where: { id: result.payload.userId },
    select: { id: true, username: true, passwordHash: true },
  });

  if (!adminUser || getPasswordFingerprint(adminUser.passwordHash) !== result.payload.pwSig) {
    const res = NextResponse.json({ error: 'Session invalidated. Please log in again.' }, { status: 401 });
    res.cookies.delete(SESSION_COOKIE_NAME);
    return { authorized: false, errorResponse: res };
  }

  const refreshedToken = createAdminToken({
    id: adminUser.id,
    username: adminUser.username,
    passwordHash: adminUser.passwordHash,
  });

  return {
    authorized: true,
    payload: result.payload,
    refreshedToken,
  };
}

/**
 * Helper to attach the rolled 40-minute cookie to any NextResponse
 */
export function setAdminCookie(response: NextResponse, token: string) {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: INACTIVITY_TIMEOUT_MS / 1000, // 40 minutes (2400 seconds)
    path: '/',
  });
}
