import { CardBone, PageSkeleton } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton page="Gegevens">
      <div className="max-w-3xl space-y-3">
        <CardBone lines={1} />
        <CardBone lines={1} />
        <CardBone lines={1} />
      </div>
    </PageSkeleton>
  );
}
