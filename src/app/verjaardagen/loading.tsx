import { CardBone, PageSkeleton } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton page="Verjaardagen">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <CardBone lines={3} className="lg:order-last" />
        <CardBone lines={6} />
      </div>
    </PageSkeleton>
  );
}
