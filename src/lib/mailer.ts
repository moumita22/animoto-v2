import nodemailer from 'nodemailer';

function getSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const from = process.env.SMTP_FROM?.trim() || user;

  if (!host || !user || !pass || !from) {
    throw new Error(
      'SMTP configuration is incomplete. Please set SMTP_HOST, SMTP_USER, SMTP_PASS, and SMTP_FROM.'
    );
  }

  return {
    host,
    port,
    secure: process.env.SMTP_SECURE === 'true' || port === 465,
    auth: { user, pass },
    from,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function validateResetUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Invalid password reset URL protocol.');
  }
  return parsed.toString();
}

/**
 * Sends a time-limited password reset link to the admin's email address.
 */
export async function sendPasswordResetEmail(toEmail: string, resetUrl: string): Promise<void> {
  const config = getSmtpConfig();
  const safeResetUrl = validateResetUrl(resetUrl);
  const htmlResetUrl = escapeHtml(safeResetUrl);

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.auth,
  });

  const subject = 'AnimoView Admin — Password Reset Request';
  const text = [
    'You requested a password reset for your AnimoView Admin account.',
    '',
    'Click the link below to set a new password (valid for 15 minutes):',
    safeResetUrl,
    '',
    'If you did not request this, you can safely ignore this email.',
  ].join('\n');

  const html = `
    <div style="font-family: sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e4e4e7; border-radius: 12px;">
      <h2 style="margin: 0 0 12px; color: #18181b;">AnimoView Admin Password Reset</h2>
      <p style="color: #3f3f46; font-size: 14px; line-height: 1.5;">
        You requested a password reset for your AnimoView Admin account. Click the button below to choose a new password. This link expires in <strong>15 minutes</strong>.
      </p>
      <p style="margin: 24px 0;">
        <a href="${htmlResetUrl}" style="display: inline-block; padding: 12px 24px; background-color: #f59e0b; color: #09090b; font-weight: 700; text-decoration: none; border-radius: 9999px; font-size: 14px;">
          Reset Admin Password
        </a>
      </p>
      <p style="color: #71717a; font-size: 12px; word-break: break-all;">
        Or copy and paste this link: ${htmlResetUrl}
      </p>
      <p style="color: #71717a; font-size: 12px; margin-top: 20px;">
        If you did not request this reset, you can safely ignore this email.
      </p>
    </div>
  `;

  await transporter.sendMail({
    from: config.from,
    to: toEmail,
    subject,
    text,
    html,
  });
}
