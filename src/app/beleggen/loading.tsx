import { CardBone, ChartBone, HeroBone, PageSkeleton, TilesBone } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton page="Beleggen">
      <div className="space-y-6">
        <HeroBone />
        <ChartBone />
        <TilesBone />
        <CardBone lines={5} />
      </div>
    </PageSkeleton>
  );
}
