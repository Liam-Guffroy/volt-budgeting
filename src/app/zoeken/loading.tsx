import { Bone, Card, CardBone, PageSkeleton } from "../skeletons";

export default function Loading() {
  return (
    <PageSkeleton label="Zoeken laden…">
      <div className="space-y-6">
        <Card className="p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_14rem_auto]">
            <Bone className="h-10 rounded-lg" />
            <Bone className="h-10 rounded-lg" />
            <Bone className="h-10 w-24 rounded-lg" />
          </div>
        </Card>
        <CardBone lines={6} />
      </div>
    </PageSkeleton>
  );
}
