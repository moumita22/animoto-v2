import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createPasswordResetToken } from '@/lib/auth';
import { sendPasswordResetEmail } from '@/lib/mailer';
import { getClientIp, checkRateLimit, recordRateLimitAttempt } from '@/lib/rate-limit';

const MAX_RESET_REQUESTS = 5;
const WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_SCOPE = 'admin_forgot_password';

const GENERIC_SUCCESS_MSG =
  'If an admin account with that email exists, a password reset link has been sent.';

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);

  try {
    const rateStatus = await checkRateLimit(RATE_LIMIT_SCOPE, ip, MAX_RESET_REQUESTS);
    if (!rateStatus.allowed) {
      return NextResponse.json(
        { error: 'Too many reset requests. Please wait 15 minutes before trying again.' },
        {
          status: 429,
          headers: {
            'Retry-After': String(rateStatus.retryAfterSeconds || 900),
          },
        }
      );
    }

    await recordRateLimitAttempt(RATE_LIMIT_SCOPE, ip, MAX_RESET_REQUESTS, WINDOW_MS);

    const body = await request.json();
    const email = (typeof body.username === 'string' ? body.username : '').trim().toLowerCase();

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: 'Please enter a valid email address.' },
        { status: 400 }
      );
    }

    const adminUser = await prisma.adminUser.findUnique({
      where: { username: email },
      select: { id: true, username: true, passwordHash: true },
    });

    if (!adminUser) {
      // Do not reveal whether the email exists
      return NextResponse.json({ success: true, message: GENERIC_SUCCESS_MSG });
    }

    const token = createPasswordResetToken(adminUser);
    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, '') || request.nextUrl.origin;
    const resetUrl = `${baseUrl}/admin/reset-password?token=${encodeURIComponent(token)}`;

    await sendPasswordResetEmail(adminUser.username, resetUrl);

    return NextResponse.json({ success: true, message: GENERIC_SUCCESS_MSG });
  } catch (error) {
    console.error('Forgot password error:', error);
    return NextResponse.json(
      { error: 'Unable to send reset email right now. Please check SMTP configuration.' },
      { status: 500 }
    );
  }
}
