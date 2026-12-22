import { CardBone, PageSkeleton } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton page="Account">
      <div className="max-w-3xl">
        <CardBone lines={2} />
      </div>
    </PageSkeleton>
  );
}
