// Ad set names carry the readable part in square brackets. Bracket parts with a dot are file names, not titles.
export function nameParts(name: string) {
  const parts = [...name.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]).filter((part) => !part.includes("."));
  const title = parts.at(-1);
  if (!title) return { title: name, detail: null };
  return { title, detail: name };
}

export const readableName = (name: string) => nameParts(name).title;
