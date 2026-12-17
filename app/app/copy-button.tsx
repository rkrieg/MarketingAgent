"use client";

import { useState } from "react";

export function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex h-8 items-center rounded-md border border-zinc-700 px-2.5 text-[13px] text-zinc-300 transition hover:border-zinc-500 hover:text-zinc-50"
    >
      {copied ? "Copied" : "Copy link"}
    </button>
  );
}
