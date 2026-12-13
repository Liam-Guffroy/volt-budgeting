import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export { Card };

/**
 * Placeholders shown by the loading.tsx files while a page's data loads. They
 * appear the moment a link is tapped (Next prefetches them), so a tap always
 * gets an answer well within the ~400 ms people notice, and they mirror each
 * page's real layout so nothing jumps when the content arrives.
 */

/** One grey block that gently pulses (still for reduced motion). */
export function Bone({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      aria-hidden
      style={style}
      className={cn("animate-pulse rounded-md bg-muted motion-reduce:animate-none", className)}
    />
  );
}

/**
 * The app header, shaped like the real one (sticky below lg): the title and
 * the page's name are known straight away, so only the month is missing.
 */
function HeaderSkeleton({ page }: { page: string }) {
  return (
    <header className="sticky top-0 z-30 -mx-4 -mt-8 mb-5 flex items-center gap-3 bg-background/85 px-4 pb-3 pt-[max(0.9rem,env(safe-area-inset-top))] backdrop-blur-md lg:static lg:mx-0 lg:mt-0 lg:mb-8 lg:gap-4 lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] text-muted-foreground">
          <span className="font-semibold text-primary">Volt</span>
        </p>
        <h1 className="truncate font-display text-2xl font-bold tracking-tight lg:text-3xl">
          {page}
        </h1>
      </div>
      <div className="hidden items-center gap-3 lg:flex">
        <Bone className="h-12 w-[24rem] rounded-full bg-card" />
        <Bone className="size-11 rounded-full bg-card" />
      </div>
    </header>
  );
}

/** Page shell: header, then the page's own placeholders. */
export function PageSkeleton({
  children,
  page,
}: {
  children: React.ReactNode;
  /** The page's name, as in the menu. */
  page: string;
}) {
  return (
    <div className="mx-auto max-w-5xl px-4 py-8" aria-busy="true">
      <span className="sr-only" role="status">
        {page} laden…
      </span>
      <HeaderSkeleton page={page} />
      {children}
    </div>
  );
}

/** The month or year switcher. */
export function NavBone() {
  return (
    <div className="mb-8 flex justify-center gap-2 sm:justify-start">
      <Bone className="size-10 rounded-full bg-card" />
      <Bone className="h-10 w-44 rounded-full bg-card" />
      <Bone className="size-10 rounded-full bg-card" />
    </div>
  );
}

/** A card with a heading and a few lines. */
export function CardBone({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <Card className={cn("p-6", className)}>
      <Bone className="h-5 w-40" />
      <Bone className="mt-2 h-4 w-64 max-w-full" />
      <div className="mt-6 space-y-3">
        {Array.from({ length: lines }, (_, i) => (
          <Bone key={i} className={cn("h-4", i % 3 === 2 ? "w-2/3" : "w-full")} />
        ))}
      </div>
    </Card>
  );
}

/** The big "over in …" card at the top of the overview pages. */
export function HeroBone() {
  return (
    <Card className="border-transparent bg-hero p-6 dark:border-transparent">
      <Bone className="h-4 w-32 bg-white/15" />
      <Bone className="mt-3 h-12 w-56 max-w-full bg-white/15" />
      <Bone className="mt-3 h-4 w-72 max-w-full bg-white/15" />
      <Bone className="mt-6 h-6 w-full rounded-full bg-white/15" />
    </Card>
  );
}

/** A row of stat tiles. */
export function TilesBone({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {Array.from({ length: count }, (_, i) => (
        <Card key={i} className="p-4">
          <Bone className="h-4 w-24" />
          <Bone className="mt-2 h-7 w-28" />
          <Bone className="mt-2 h-3 w-20" />
        </Card>
      ))}
    </div>
  );
}

/** Columns standing in for a chart. */
export function ChartBone({ bars = 12 }: { bars?: number }) {
  const heights = [55, 30, 70, 45, 80, 40, 65, 35, 75, 50, 60, 42];
  return (
    <Card className="p-6">
      <Bone className="h-5 w-40" />
      <Bone className="mt-2 h-4 w-64 max-w-full" />
      <div className="mt-6 flex h-44 items-end gap-2">
        {Array.from({ length: bars }, (_, i) => (
          <Bone
            key={i}
            className="flex-1 rounded-b-none"
            style={{ height: `${heights[i % heights.length]}%` }}
          />
        ))}
      </div>
    </Card>
  );
}

/** A planner section: header line, then a card with a form and rows. */
export function SectionBone({ rows = 3 }: { rows?: number }) {
  return (
    <section>
      <div className="mb-3 flex items-center justify-between">
        <Bone className="h-5 w-40" />
        <Bone className="h-5 w-16" />
      </div>
      <Card className="p-4">
        <div className="flex gap-2">
          <Bone className="h-10 flex-1 rounded-lg" />
          <Bone className="h-10 w-24 rounded-lg" />
          <Bone className="h-10 w-24 rounded-lg" />
        </div>
        <div className="mt-4 divide-y divide-border">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="flex items-center gap-3 py-3">
              <Bone className="h-4 flex-1" />
              <Bone className="h-4 w-16" />
            </div>
          ))}
        </div>
      </Card>
    </section>
  );
}
