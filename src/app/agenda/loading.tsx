import { Bone, Card, CardBone, NavBone, PageSkeleton, TilesBone } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton page="Agenda">
      <NavBone />
      <div className="space-y-6">
        <TilesBone />
        <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
          <Card className="p-3 sm:p-4">
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: 35 }, (_, i) => (
                <Bone key={i} className="h-14 rounded-xl sm:h-24" />
              ))}
            </div>
          </Card>
          <CardBone lines={5} />
        </div>
      </div>
    </PageSkeleton>
  );
}
