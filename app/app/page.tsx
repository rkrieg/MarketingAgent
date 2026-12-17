import { Suspense } from "react";
import { LatestBrief } from "./brief-view";

function BriefSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-6">
      <div className="h-14 w-72 rounded-lg bg-zinc-900" />
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-24 rounded-xl bg-zinc-900" />
        ))}
      </div>
      <div className="h-80 rounded-xl bg-zinc-900" />
    </div>
  );
}

export default function BriefPage() {
  return (
    <Suspense fallback={<BriefSkeleton />}>
      <LatestBrief />
    </Suspense>
  );
}
