import { quickAddKey } from "@/lib/quick-adds";
import { cn } from "@/lib/utils";

// Soft background + dark ink pairs, each readable in both themes.
const TONES = [
  "bg-[#dfeaf7] text-[#2d4f7c] dark:bg-[#22293a] dark:text-[#a9c6ea]",
  "bg-[#f3e3f0] text-[#7a3a6c] dark:bg-[#302530] dark:text-[#e2b3d6]",
  "bg-[#fde7cf] text-[#8a4a0f] dark:bg-[#352a1f] dark:text-[#f6c48a]",
  "bg-[#dcefe3] text-[#1f5e45] dark:bg-[#1f2e27] dark:text-[#8fd4ae]",
  "bg-[#ece8dc] text-[#5a4e2e] dark:bg-[#2c2a25] dark:text-[#d8cba5]",
] as const;

/**
 * A rounded square with an entry's first letter, in a colour picked from its
 * name — the same name always gets the same colour ("boodschappen" and
 * "Boodschappen" too), so categories are recognisable down a list. Decorative:
 * the name itself is right next to it.
 */
export function LetterTile({ name, className }: { name: string; className?: string }) {
  const key = quickAddKey(name);
  let hash = 0;
  for (const ch of key) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const letter = name.trim().charAt(0).toUpperCase() || "?";

  return (
    <span
      aria-hidden
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-xl text-[15px] font-semibold sm:size-10 sm:rounded-2xl",
        TONES[hash % TONES.length],
        className,
      )}
    >
      {letter}
    </span>
  );
}
