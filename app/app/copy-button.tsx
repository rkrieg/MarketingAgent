"use client";

import { useState } from "react";

export function CopyButton({ value, label = "Copy link" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex h-8 items-center rounded-md border border-line-strong px-2.5 text-[13px] text-body transition hover:border-subtle hover:text-fg"
    >
      {copied ? "Copied" : label}
    </button>
  );
}
