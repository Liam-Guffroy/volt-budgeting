import { CardBone, ChartBone, HeroBone, NavBone, PageSkeleton, TilesBone } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton label="Statistieken laden…">
      <NavBone />
      <div className="space-y-6">
        <HeroBone />
        <TilesBone />
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <ChartBone bars={10} />
          </div>
          <CardBone lines={6} className="lg:col-span-2" />
        </div>
      </div>
    </PageSkeleton>
  );
}
