import Link from "next/link";
import { AuthShell } from "@/app/auth-shell";
import { inputClass, primaryButton } from "@/app/app/ui";
import { requestPasswordReset } from "@/app/actions/auth";

async function ForgotForm({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { sent } = await searchParams;

  if (sent) {
    return (
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-body">
          If that email has a Maestro account, a link to choose a new password is on its way. It works once, for the next hour.
        </p>
        <p className="text-muted">Nothing after a few minutes? Check spam, or ask your admin.</p>
        <Link href="/login" className="font-medium text-fg underline underline-offset-2">
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form action={requestPasswordReset} className="flex flex-col gap-4">
      <p className="text-sm text-muted">Enter the email you sign in with. We&apos;ll send you a link to choose a new password.</p>
      <label className="flex flex-col gap-2 text-sm">
        Email
        <input name="email" type="email" autoComplete="username" required autoFocus className={inputClass} />
      </label>
      <button
        type="submit"
        className={`${primaryButton} mt-2`}
      >
        Send reset link
      </button>
      <Link href="/login" className="text-center text-sm text-muted underline underline-offset-2 hover:text-fg">
        Back to sign in
      </Link>
    </form>
  );
}

export default function ForgotPage({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  return (
    <AuthShell title="Forgot your password?">
      <ForgotForm searchParams={searchParams} />
    </AuthShell>
  );
}
