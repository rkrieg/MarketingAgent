export async function sendInviteEmail(to: string, link: string) {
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
      subject: "You're invited to Maestro",
      text: `Use this link to join Maestro and choose your password:\n${link}\n`,
    }),
  });

  return response.ok;
}
