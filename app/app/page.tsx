import { Suspense } from "react";
import { BriefPageBody } from "./brief-view";

function BriefSkeleton() {
  return (
    <div className="flex animate-pulse flex-col gap-6">
      <div className="h-16 w-72 max-w-full rounded-2xl bg-raised" />
      <div className="h-12 rounded-2xl bg-raised" />
      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <div className="h-96 rounded-2xl bg-raised" />
        <div className="h-96 rounded-2xl bg-raised" />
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
