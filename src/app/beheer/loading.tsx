import { CardBone, PageSkeleton } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton label="Beheer laden…">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0 space-y-6">
          <CardBone lines={6} />
          <CardBone lines={2} />
        </div>
        <CardBone lines={3} className="lg:self-start" />
      </div>
    </PageSkeleton>
  );
}
