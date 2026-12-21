"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { updateRules } from "@/app/actions/rules";
import { changedRules, defaultRules, ruleInfo, ruleKeys, showRule, type RuleKey, type Rules } from "@/lib/brief/rules";
import { plural } from "../format";
import { Badge, Callout, Card, ghostButton, inputClass, primaryButton } from "../ui";

type NumberKey = { [K in RuleKey]: Rules[K] extends number ? K : never }[RuleKey];
type SwitchKey = Exclude<RuleKey, NumberKey>;
// Numbers stay text while someone types, so an empty box is not a zero.
type Draft = { [K in RuleKey]: Rules[K] extends boolean ? boolean : string };

const toDraft = (rules: Rules) =>
  Object.fromEntries(ruleKeys.map((key) => [key, typeof rules[key] === "boolean" ? rules[key] : String(rules[key])])) as Draft;

const toRules = (draft: Draft) =>
  Object.fromEntries(
    ruleKeys.map((key) => {
      const value = draft[key];
      return [key, typeof value === "boolean" ? value : value.trim() === "" ? Number.NaN : Number(value)];
    }),
  ) as Rules;

type FormProps = { saved: Rules; basedOn: string | null; canEdit: boolean };

// The fields start over when newer rules arrive. The message lives out here so it survives that.
export function RulesForm(props: FormProps) {
  const [message, setMessage] = useState<string | null>(null);
  return <Fields key={props.basedOn ?? "default"} {...props} message={message} setMessage={setMessage} />;
}

function Fields({ saved, basedOn, canEdit, message, setMessage }: FormProps & { message: string | null; setMessage: (message: string | null) => void }) {
  const [draft, setDraft] = useState(() => toDraft(saved));
  const [errors, setErrors] = useState<Partial<Record<RuleKey, string>>>({});
  const [pending, startTransition] = useTransition();

  const rules = toRules(draft);
  const changed = changedRules(saved, rules);
  const dirty = changed.length > 0;

  // Closing the tab with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const set = (key: RuleKey, value: string | boolean) => {
    setDraft((now) => ({ ...now, [key]: value }));
    setErrors((now) => ({ ...now, [key]: undefined }));
    setMessage(null);
  };

  const save = () =>
    startTransition(async () => {
      // JSON has no NaN, so an empty box goes as null and comes back as an error on that rule.
      const input = Object.fromEntries(ruleKeys.map((key) => [key, Number.isNaN(rules[key]) ? null : rules[key]]));
      try {
        const result = await updateRules(input, basedOn);
        setMessage(result.ok ? null : result.message);
        setErrors(result.ok ? {} : (result.fields ?? {}));
      } catch {
        setMessage("Couldn't save. Check your connection and try again.");
      }
    });

  const row = (key: RuleKey, sentence: ReactNode, hint: string) => {
    const isDefault = rules[key] === defaultRules[key];
    return (
      <div className="flex flex-col gap-1.5 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-fg">{sentence}</div>
          <Badge tone={ruleInfo[key].source === "renny" ? "neutral" : "accent"}>
            {ruleInfo[key].source === "renny" ? "Renny's rule" : "Maestro's default"}
          </Badge>
        </div>
        <p id={`${key}-hint`} className="max-w-xl text-[13px] leading-snug text-muted">
          {hint}
        </p>
        {errors[key] ? (
          <p id={`${key}-error`} className="text-[13px] font-medium text-critical">
            {errors[key]}
          </p>
        ) : null}
        {isDefault ? null : (
          <p className="text-[13px] text-subtle">
            Starting rule: {showRule(key, defaultRules[key])}
            {canEdit ? (
              <button
                type="button"
                onClick={() => set(key, toDraft(defaultRules)[key])}
                className="ml-2 font-medium text-body underline underline-offset-2 hover:text-fg"
              >
                Use it
              </button>
            ) : null}
          </p>
        )}
      </div>
    );
  };

  const box = (key: NumberKey, label: string) => {
    if (!canEdit) return <strong className="font-semibold tabular-nums">{showRule(key, saved[key])}</strong>;
    const { prefix, suffix } = ruleInfo[key];
    return (
      <span className="inline-flex items-center gap-1.5">
        {prefix}
        <input
          type="text"
          inputMode="decimal"
          aria-label={label}
          aria-describedby={`${key}-hint${errors[key] ? ` ${key}-error` : ""}`}
          aria-invalid={Boolean(errors[key])}
          value={draft[key]}
          onChange={(event) => set(key, event.target.value)}
          className={`${inputClass} w-[72px] text-center tabular-nums ${errors[key] ? "border-critical" : ""}`}
        />
        {suffix === "%" ? "%" : suffix === " days" ? "days" : suffix === "x average" ? "x" : null}
      </span>
    );
  };

  const toggle = (key: SwitchKey, label: string) => {
    const on = draft[key];
    if (!canEdit) return <span>{label}: <strong className="font-semibold">{on ? "On" : "Off"}</strong></span>;
    return (
      <button type="button" role="switch" aria-checked={on} aria-describedby={`${key}-hint`} onClick={() => set(key, !on)} className="flex items-center gap-3 text-left">
        <span aria-hidden className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${on ? "bg-good-solid" : "bg-line-strong"}`}>
          <span className={`size-4 rounded-full bg-white shadow-sm transition-transform ${on ? "translate-x-4" : ""}`} />
        </span>
        {label}
      </button>
    );
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (dirty && !pending) save();
      }}
      className="flex flex-col gap-6"
    >
      <Card title="Raising a budget" description="An ad set can be raised when it earns more per $1 than the account average over 14 days." flush>
        <div className="divide-y divide-line">
          {row("raiseCapPct", <>Raise by at most {box("raiseCapPct", "Biggest raise at once, percent")} at a time</>, "Example: at 20%, a $100 budget goes to $120 at most.")}
          {row("raiseMinLeads", <>Only after it has brought in {box("raiseMinLeads", "Leads needed before a raise")} leads</>, "With fewer leads, good results may just be luck.")}
          {row("bbysRaises", toggle("bbysRaises", "Allow raises on Buy Before You Sell"), "Starts off, because these ads earn back less than they cost.")}
        </div>
      </Card>

      <Card title="Cutting a budget" description="An ad set can be cut when its leads cost more than the account average, over both the last 7 and 14 days." />

      <Card title="Before any raise or cut" flush>
        <div className="divide-y divide-line">
          {row("cooldownDays", <>Wait {box("cooldownDays", "Days to wait after a budget change")} after the last budget change</>, "Gives the ads time to settle before judging them again.")}
          {row("topDayPct", <>Hold off if one day made up more than {box("topDayPct", "Most one day may count for, percent")} of the result</>, "So one unusual day can't decide a budget.")}
        </div>
      </Card>

      <Card title="Turning an ad set off" flush>
        <div className="divide-y divide-line">
          {row("killNoLeadSpend", <>Turn off after spending {box("killNoLeadSpend", "Dollars spent with no leads")} with no leads</>, "For new ad sets.")}
          {row(
            "killHighCplSpend",
            <>Turn off after spending {box("killHighCplSpend", "Dollars spent with costly leads")} if leads are too expensive</>,
            "For new ad sets. The next rule says what too expensive means.",
          )}
          {row("killHighCplMultiple", <>Too expensive means over {box("killHighCplMultiple", "Times the account average")} {canEdit ? "the average cost per lead" : "cost per lead"}</>, "Example: at 1.75x, if leads cost $20 on average, anything over $35 is too expensive.")}
          {row("newAdSetDays", <>An ad set is new for its first {box("newAdSetDays", "Days an ad set counts as new")}</>, "New ad sets are only turned off, never raised or cut.")}
          {row("killNeverLead", toggle("killNeverLead", "Also turn off older ad sets that never got a lead"), "Uses the same no-leads limit, however old the ad set is.")}
        </div>
      </Card>

      {message ? <Callout tone="critical" title={message} /> : null}

      {canEdit && dirty ? (
        <div className="sticky bottom-4 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line-strong bg-surface px-5 py-3 shadow-lg">
          <span className="text-sm text-body">{plural(changed.length, "unsaved change")}</span>
          <span className="flex items-center gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setDraft(toDraft(saved));
                setErrors({});
                setMessage(null);
              }}
              className={ghostButton}
            >
              Discard
            </button>
            <button type="submit" disabled={pending} className={`${primaryButton} disabled:opacity-60`}>
              {pending ? "Saving…" : "Save rules"}
            </button>
          </span>
        </div>
      ) : null}
    </form>
  );
}
