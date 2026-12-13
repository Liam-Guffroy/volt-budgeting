import { CardBone, HeroBone, NavBone, PageSkeleton } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton label="Samen laden…">
      <NavBone />
      <div className="space-y-6">
        <HeroBone />
        <div className="grid gap-6 lg:grid-cols-2">
          <CardBone lines={4} />
          <CardBone lines={5} />
        </div>
      </div>
    </PageSkeleton>
  );
}
