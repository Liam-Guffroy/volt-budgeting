import { CardBone, PageSkeleton } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton page="Categorieën">
      <div className="space-y-8">
        <CardBone lines={3} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <CardBone />
          <CardBone />
          <CardBone />
        </div>
      </div>
    </PageSkeleton>
  );
}
