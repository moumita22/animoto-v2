import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';

export function getClientIp(request: NextRequest): string {
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  const vercelForwarded = request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim();
  if (vercelForwarded) return vercelForwarded;

  const forwardedFor = request.headers.get('x-forwarded-for')?.split(',')[0].trim();
  if (forwardedFor) return forwardedFor;

  return '127.0.0.1';
}

export async function checkRateLimit(
  scope: string,
  identifier: string,
  maxAttempts: number
): Promise<{ allowed: boolean; remainingAttempts: number; retryAfterSeconds?: number }> {
  const key = `${scope}:${identifier}`;
  const now = new Date();

  const record = await prisma.rateLimitBucket.findUnique({ where: { key } });
  if (!record) {
    return { allowed: true, remainingAttempts: maxAttempts };
  }

  if (record.lockedUntil && record.lockedUntil > now) {
    const retryAfterSeconds = Math.ceil((record.lockedUntil.getTime() - now.getTime()) / 1000);
    return { allowed: false, remainingAttempts: 0, retryAfterSeconds };
  }

  if (record.windowEndsAt <= now) {
    await prisma.rateLimitBucket.deleteMany({ where: { key } });
    return { allowed: true, remainingAttempts: maxAttempts };
  }

  return {
    allowed: true,
    remainingAttempts: Math.max(0, maxAttempts - record.attempts),
  };
}

export async function recordRateLimitAttempt(
  scope: string,
  identifier: string,
  maxAttempts: number,
  windowMs: number
): Promise<{ remainingAttempts: number; lockoutTriggered: boolean; retryAfterSeconds?: number }> {
  const key = `${scope}:${identifier}`;
  const now = new Date();
  const nextWindowEnd = new Date(now.getTime() + windowMs);

  // Opportunistically clean up expired buckets to keep table compact
  if (Math.random() < 0.05) {
    prisma.rateLimitBucket
      .deleteMany({
        where: {
          windowEndsAt: { lt: now },
          OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
        },
      })
      .catch(() => {});
  }

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.rateLimitBucket.findUnique({ where: { key } });

    if (!existing || existing.windowEndsAt <= now) {
      const lockedUntil = maxAttempts <= 1 ? nextWindowEnd : null;
      await tx.rateLimitBucket.upsert({
        where: { key },
        create: { key, attempts: 1, windowEndsAt: nextWindowEnd, lockedUntil },
        update: { attempts: 1, windowEndsAt: nextWindowEnd, lockedUntil },
      });
      return {
        remainingAttempts: Math.max(0, maxAttempts - 1),
        lockoutTriggered: Boolean(lockedUntil),
        retryAfterSeconds: lockedUntil ? Math.ceil(windowMs / 1000) : undefined,
      };
    }

    const attempts = existing.attempts + 1;
    const lockoutTriggered = attempts >= maxAttempts;
    const lockedUntil = lockoutTriggered ? nextWindowEnd : existing.lockedUntil;

    await tx.rateLimitBucket.update({
      where: { key },
      data: {
        attempts,
        ...(lockoutTriggered ? { windowEndsAt: nextWindowEnd, lockedUntil } : {}),
      },
    });

    return {
      remainingAttempts: Math.max(0, maxAttempts - attempts),
      lockoutTriggered,
      retryAfterSeconds: lockoutTriggered ? Math.ceil(windowMs / 1000) : undefined,
    };
  });

  return result;
}

export async function clearRateLimit(scope: string, identifier: string): Promise<void> {
  const key = `${scope}:${identifier}`;
  await prisma.rateLimitBucket.deleteMany({ where: { key } });
}
