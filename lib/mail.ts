async function sendEmail(to: string, subject: string, text: string) {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return false;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM?.trim() || "Maestro <noreply@infinitymediala.com>",
      to,
      subject,
      text,
    }),
  });

  return response.ok;
}

export function sendInviteEmail(to: string, link: string) {
  return sendEmail(to, "You're invited to Maestro", `Use this link to join Maestro and choose your password:\n${link}\n`);
}

export function sendPasswordResetEmail(to: string, link: string) {
  return sendEmail(
    to,
    "Reset your Maestro password",
    `Use this link to choose a new password for Maestro:\n${link}\n\nIt works once, for the next hour. If you didn't ask for this, you can ignore this email.\n`,
  );
}
