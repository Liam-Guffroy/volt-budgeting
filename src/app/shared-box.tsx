import { cn } from "@/lib/utils";

/** "Gedeeld": this cost was paid for the whole household (see /samen). */
export function SharedBox({
  defaultChecked,
  className,
}: {
  defaultChecked?: boolean;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex w-fit cursor-pointer items-center gap-2 text-sm pointer-coarse:min-h-11",
        className,
      )}
    >
      {/* Unticked boxes aren't sent: this says the choice was there. */}
      <input type="hidden" name="canShare" value="1" />
      <input
        type="checkbox"
        name="shared"
        defaultChecked={defaultChecked}
        className="size-[1.125rem] cursor-pointer accent-primary"
      />
      <span>
        Gedeeld <span className="text-muted-foreground">(voor het huishouden betaald)</span>
      </span>
    </label>
  );
}
