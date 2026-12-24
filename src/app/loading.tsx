import { Bone, CardBone, PageSkeleton } from "./skeletons";

export default function Loading() {
  return (
    <PageSkeleton page="Vandaag">
      <Bone className="-mt-3 mb-6 h-5 w-64 max-w-full lg:-mt-6" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-6">
          <Bone className="h-11 w-full rounded-2xl bg-card" />
          <CardBone lines={5} />
          <CardBone lines={4} />
        </div>
        <div className="space-y-6">
          <CardBone lines={3} />
          <CardBone lines={2} />
        </div>
      </div>
    </PageSkeleton>
  );
}
