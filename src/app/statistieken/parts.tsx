import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Small building blocks shared by the statistics and year pages. */

export function Heading({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-5">
      <h2 className="font-display text-lg font-bold">{title}</h2>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

export function Empty({
  children,
  action,
}: {
  children: React.ReactNode;
  /** Where to go to fill it, e.g. the planner's cost form. */
  action?: { href: string; label: string };
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">{children}</p>
      {action ? (
        <Link href={action.href} className={buttonVariants({ variant: "outline", size: "sm" })}>
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}

/** Stat tile: label, value (proportional figures — it stands alone), a note. */
export function Tile({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      {/* Two tiles sit side by side on a phone: "€ 30.840,32" has to fit there. */}
      <p
        className={cn("mt-1 truncate font-display text-2xl font-bold", value.length > 9 && "max-sm:text-lg max-sm:leading-8")}
        title={value}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{children}</p>
    </Card>
  );
}
