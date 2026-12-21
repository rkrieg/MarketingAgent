export const rangeDays = { "7": 7, "30": 30, "90": 90, all: null } as const;

export type Range = keyof typeof rangeDays | "custom";

export const rangeOptions: { value: Range; label: string }[] = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "all", label: "All time" },
  { value: "custom", label: "Custom dates" },
];

export function readRange(value: unknown): Range {
  return rangeOptions.find((option) => option.value === value)?.value ?? "30";
}
