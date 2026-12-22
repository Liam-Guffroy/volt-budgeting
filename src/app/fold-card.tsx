import { cookies } from "next/headers";
import { COLLAPSE_COOKIE, parseCollapsed } from "@/lib/collapse";
import { FoldCardView } from "./fold-card-view";

export interface FoldCardProps {
  /** Unique over all pages: the folded state is remembered under it. */
  id: string;
  title: string;
  description?: React.ReactNode;
  /** Shown next to the title while folded, e.g. the total. */
  summary?: string;
  className?: string;
  children: React.ReactNode;
}

/**
 * A card whose heading folds it away. `closed` for the ones that start folded;
 * `show` opens it regardless, for a link that points inside.
 */
export async function FoldCard({
  closed = false,
  show = false,
  ...props
}: FoldCardProps & { closed?: boolean; show?: boolean }) {
  const listed = parseCollapsed((await cookies()).get(COLLAPSE_COOKIE)?.value).has(props.id);
  return <FoldCardView {...props} usuallyOpen={!closed} initialOpen={show || listed === closed} />;
}
