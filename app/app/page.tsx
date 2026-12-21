import { Suspense } from "react";
import { BriefPageBody } from "./brief-view";

function BriefSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-6">
      <div className="h-14 w-72 rounded-lg bg-raised" />
      <div className="h-11 border-b border-line" />
      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <div className="h-96 rounded-xl bg-raised" />
        <div className="h-96 rounded-xl bg-raised" />
      </div>
    </div>
  );
}

export default function BriefPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={<BriefSkeleton />}>
      <BriefPageBody searchParams={searchParams} />
    </Suspense>
  );
}
