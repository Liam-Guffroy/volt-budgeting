import { CardBone, ChartBone, HeroBone, NavBone, PageSkeleton, TilesBone } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton page="Jaar">
      <NavBone />
      <div className="space-y-6">
        <HeroBone />
        <TilesBone />
        <ChartBone />
        <CardBone lines={8} />
      </div>
    </PageSkeleton>
  );
}
