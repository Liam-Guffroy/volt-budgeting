import { CardBone, PageSkeleton } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton page="Bank inlezen">
      <div className="max-w-3xl">
        <CardBone lines={2} />
      </div>
    </PageSkeleton>
  );
}
