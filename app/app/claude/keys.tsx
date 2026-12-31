"use client";

import { useState, useTransition } from "react";
import { makeConnectorKey, removeConnectorKey } from "@/app/actions/connector";
import { CopyButton } from "../copy-button";
import { Callout, dangerButton, ghostButton, primaryButton } from "../ui";

export type KeyItem = { id: string; hint: string; meta: string };

export function Keys({ keys }: { keys: KeyItem[] }) {
  const [pending, startTransition] = useTransition();
  const [fresh, setFresh] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const make = () =>
    startTransition(async () => {
      setMessage(null);
      try {
        const result = await makeConnectorKey();
        if (result.ok) setFresh(result.key);
        else setMessage(result.message);
      } catch {
        setMessage("Couldn't make a key. Check your connection and try again.");
      }
    });

  const remove = (id: string) =>
    startTransition(async () => {
      setMessage(null);
      try {
        const result = await removeConnectorKey(id);
        if (!result.ok) setMessage(result.message ?? "Couldn't remove the key.");
        setConfirming(null);
      } catch {
        setMessage("Couldn't remove the key. Check your connection and try again.");
      }
    });

  return (
    <div className="flex flex-col">
      {fresh ? (
        <div className="flex flex-col gap-2 border-b border-line px-4 sm:px-6 py-4">
          <p className="text-sm font-medium text-fg">Your new key</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 rounded-lg border border-line-strong bg-field px-4 py-2 font-mono text-sm text-fg [overflow-wrap:anywhere]">
              {fresh}
            </code>
            <CopyButton value={fresh} label="Copy key" />
          </div>
          <p className="text-sm text-muted">Copy it now and paste it into Claude. It won&apos;t be shown again.</p>
        </div>
      ) : null}

      {keys.length === 0 ? (
        <p className="px-4 sm:px-6 py-4 text-sm text-muted">No keys yet.</p>
      ) : (
        <ul className="divide-y divide-line">
          {keys.map((key) => (
            <li key={key.id} className="flex flex-wrap items-center justify-between gap-4 px-4 sm:px-6 py-4">
              <span className="flex min-w-0 flex-col">
                <code className="font-mono text-sm text-fg">{key.hint}</code>
                <span className="text-xs text-subtle">{key.meta}</span>
              </span>
              {confirming === key.id ? (
                <span className="flex items-center gap-1">
                  <span className="text-sm text-muted">Claude stops working with this key.</span>
                  <button type="button" disabled={pending} onClick={() => remove(key.id)} className={`${dangerButton} text-critical!`}>
                    Remove
                  </button>
                  <button type="button" disabled={pending} onClick={() => setConfirming(null)} className={ghostButton}>
                    Cancel
                  </button>
                </span>
              ) : (
                <button type="button" disabled={pending} onClick={() => setConfirming(key.id)} className={ghostButton}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-col gap-4 border-t border-line px-4 sm:px-6 py-4">
        {message ? <Callout tone="critical" title={message} /> : null}
        <div>
          <button type="button" disabled={pending} onClick={make} className={`${primaryButton} disabled:opacity-60`}>
            {pending ? "Working…" : "Make a key"}
          </button>
        </div>
      </div>
    </div>
  );
}
