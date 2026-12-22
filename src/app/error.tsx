"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";

/** Shown instead of a page that failed to load, e.g. while the database is unreachable. */
export default function PageError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[70dvh] max-w-md flex-col items-start justify-center gap-4 px-4">
      <h1 className="font-display text-3xl font-bold">Deze pagina kon niet laden</h1>
      <p className="text-muted-foreground">
        Je gegevens zijn veilig. Meestal is de verbinding even weg; probeer het zo nog eens.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={pending}
          onClick={() =>
            // Fetch the page again from the server, then render it.
            start(() => {
              router.refresh();
              reset();
            })
          }
        >
          {pending ? "Bezig…" : "Opnieuw proberen"}
        </Button>
        {/* A full page load, in case the app itself is stuck. */}
        <a href="/" className={buttonVariants({ variant: "outline" })}>
          Naar de planner
        </a>
      </div>
      {error.digest ? (
        <p className="text-xs text-muted-foreground">Foutcode {error.digest}</p>
      ) : null}
    </main>
  );
}
