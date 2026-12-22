import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Niet gevonden — Volt" };

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-start justify-center gap-4 px-4">
      <h1 className="font-display text-3xl font-bold">Deze pagina bestaat niet</h1>
      <p className="text-muted-foreground">
        Misschien is de link oud of staat er een typfout in het adres.
      </p>
      <Link href="/" className={buttonVariants()}>
        Naar de planner
      </Link>
    </main>
  );
}
