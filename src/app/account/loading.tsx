import { CardBone, PageSkeleton } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton page="Account">
      <div className="space-y-6">
        <CardBone lines={2} />
        <CardBone lines={2} />
        <CardBone lines={2} />
      </div>
    </PageSkeleton>
  );
}
