import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import bcrypt from 'bcryptjs';
import { createAdminToken, SESSION_COOKIE_NAME, INACTIVITY_TIMEOUT_MS } from '@/lib/auth';
import {
  getClientIp,
  checkRateLimit,
  recordRateLimitAttempt,
  clearRateLimit,
} from '@/lib/rate-limit';

const MAX_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes lockout
const RATE_LIMIT_SCOPE = 'admin_login';

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);

  try {
    // 1. Check PostgreSQL-backed rate limit before executing intensive operations
    const rateStatus = await checkRateLimit(RATE_LIMIT_SCOPE, ip, MAX_ATTEMPTS);
    if (!rateStatus.allowed) {
      const minutesRemaining = Math.max(1, Math.ceil((rateStatus.retryAfterSeconds || 60) / 60));
      return NextResponse.json(
        {
          error: `Too many failed login attempts. Please wait ${minutesRemaining} minute${minutesRemaining === 1 ? '' : 's'} before trying again.`,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(rateStatus.retryAfterSeconds || 900),
          },
        }
      );
    }

    const body = await request.json();
    const username = (typeof body.username === 'string' ? body.username : '').trim().toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';

    if (!username || !password) {
      return NextResponse.json({ error: 'Username and password are required' }, { status: 400 });
    }

    // Lookup user in PostgreSQL database
    const adminUser = await prisma.adminUser.findUnique({
      where: { username },
    });

    if (!adminUser) {
      const fail = await recordRateLimitAttempt(
        RATE_LIMIT_SCOPE,
        ip,
        MAX_ATTEMPTS,
        LOCKOUT_WINDOW_MS
      );
      const remainingMsg = fail.lockoutTriggered
        ? 'Too many failed login attempts. Locked out for 15 minutes.'
        : `Invalid username or password. (${fail.remainingAttempts} attempt${fail.remainingAttempts === 1 ? '' : 's'} remaining)`;
      return NextResponse.json(
        { error: remainingMsg },
        {
          status: fail.lockoutTriggered ? 429 : 401,
          ...(fail.lockoutTriggered && {
            headers: { 'Retry-After': String(fail.retryAfterSeconds || 900) },
          }),
        }
      );
    }

    // Verify bcrypt hash
    const isPasswordValid = await bcrypt.compare(password, adminUser.passwordHash);
    if (!isPasswordValid) {
      const fail = await recordRateLimitAttempt(
        RATE_LIMIT_SCOPE,
        ip,
        MAX_ATTEMPTS,
        LOCKOUT_WINDOW_MS
      );
      const remainingMsg = fail.lockoutTriggered
        ? 'Too many failed login attempts. Locked out for 15 minutes.'
        : `Invalid username or password. (${fail.remainingAttempts} attempt${fail.remainingAttempts === 1 ? '' : 's'} remaining)`;
      return NextResponse.json(
        { error: remainingMsg },
        {
          status: fail.lockoutTriggered ? 429 : 401,
          ...(fail.lockoutTriggered && {
            headers: { 'Retry-After': String(fail.retryAfterSeconds || 900) },
          }),
        }
      );
    }

    // Login successful: Reset rate limit tracker for this IP
    await clearRateLimit(RATE_LIMIT_SCOPE, ip);

    // Create 40-minute server auth token
    const token = createAdminToken({
      id: adminUser.id,
      username: adminUser.username,
      passwordHash: adminUser.passwordHash,
    });

    const response = NextResponse.json({
      success: true,
      user: { username: adminUser.username },
    });

    // Set secure httpOnly cookie with 40-minute maxAge
    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: INACTIVITY_TIMEOUT_MS / 1000, // 2400 seconds (40 mins)
      path: '/',
    });

    // Clean up any old legacy cookie
    response.cookies.delete('admin_session');

    return response;
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Server error during login' }, { status: 500 });
  }
}
