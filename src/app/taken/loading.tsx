import { CardBone, PageSkeleton } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton page="Taken">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <CardBone lines={6} />
        <CardBone lines={3} />
      </div>
    </PageSkeleton>
  );
}
