import { CardBone, ChartBone, HeroBone, PageSkeleton } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton page="Vermogen">
      <div className="space-y-6">
        <HeroBone />
        <ChartBone />
        <CardBone lines={5} />
      </div>
    </PageSkeleton>
  );
}
