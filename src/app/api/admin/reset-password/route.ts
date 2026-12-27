import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { verifyPasswordResetToken, getPasswordFingerprint } from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!token) {
      return NextResponse.json({ error: 'Reset token is required.' }, { status: 400 });
    }

    if (newPassword.length < 10) {
      return NextResponse.json(
        { error: 'New password must be at least 10 characters long.' },
        { status: 400 }
      );
    }

    const verification = verifyPasswordResetToken(token);
    if (!verification.valid || !verification.payload) {
      const msg =
        verification.reason === 'expired'
          ? 'This reset link has expired. Please request a new one.'
          : 'Invalid or tampered reset link.';
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const adminUser = await prisma.adminUser.findUnique({
      where: { id: verification.payload.userId },
      select: { id: true, passwordHash: true },
    });

    if (
      !adminUser ||
      getPasswordFingerprint(adminUser.passwordHash) !== verification.payload.pwSig
    ) {
      return NextResponse.json(
        { error: 'This reset link has already been used or is no longer valid.' },
        { status: 400 }
      );
    }

    const salt = await bcrypt.genSalt(10);
    const newHash = await bcrypt.hash(newPassword, salt);

    await prisma.adminUser.update({
      where: { id: adminUser.id },
      data: { passwordHash: newHash },
    });

    return NextResponse.json({
      success: true,
      message: 'Password updated successfully. You can now log in.',
    });
  } catch (error) {
    console.error('Reset password error:', error);
    return NextResponse.json(
      { error: 'Failed to reset password. Please try again.' },
      { status: 500 }
    );
  }
}
