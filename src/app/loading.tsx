import { Bone, Card, NavBone, PageSkeleton, SectionBone } from "./skeletons";

/** Planner: month switcher, the sections, and the results panel. */
export default function Loading() {
  return (
    <PageSkeleton label="Planner laden…">
      <NavBone />
      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div className="min-w-0 space-y-8">
          <SectionBone rows={4} />
          <SectionBone rows={2} />
          <SectionBone rows={3} />
        </div>
        <Card className="min-w-0 p-6 lg:self-start">
          <Bone className="h-4 w-32" />
          <Bone className="mt-3 h-10 w-44" />
          <div className="mt-6 grid grid-cols-2 gap-3">
            <Bone className="h-16 rounded-lg" />
            <Bone className="h-16 rounded-lg" />
          </div>
          <div className="mt-6 space-y-3">
            <Bone className="h-4 w-full" />
            <Bone className="h-4 w-5/6" />
            <Bone className="h-4 w-2/3" />
          </div>
        </Card>
      </div>
    </PageSkeleton>
  );
}
