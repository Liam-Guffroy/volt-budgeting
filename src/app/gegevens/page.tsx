import { Download, FileJson, FileSpreadsheet } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { AppHeader } from "../app-header";

export const metadata = { title: "Gegevens — Volt" };

const DOWNLOADS = [
  {
    href: "/export?soort=alles",
    Icon: FileJson,
    title: "Volledige back-up",
    text: "Alles in één bestand: inkomen, vaste en eenmalige posten, budgetten, categorieën, snelknoppen, afgesloten maanden, je ingelezen BUX-transacties en je vermogen.",
    file: "JSON",
  },
  {
    href: "/export?soort=eenmalig",
    Icon: FileSpreadsheet,
    title: "Eenmalige posten",
    text: "Alle eenmalige kosten en inkomsten van elke maand, met datum. Opent in Excel of Numbers.",
    file: "CSV",
  },
  {
    href: "/export?soort=vast",
    Icon: FileSpreadsheet,
    title: "Vaste kosten",
    text: "Je terugkerende kosten met hun frequentie en wat ze per maand kosten.",
    file: "CSV",
  },
] as const;

/**
 * Your own data as files, so it never lives only in Volt's database. Only the
 * logged-in account's rows; the export route checks that itself too.
 */
export default async function DataPage() {
  await requireUser();

  return (
    <div className="page mx-auto max-w-5xl px-4 py-8">
      <AppHeader active="gegevens" />

      <p className="mb-6 max-w-prose text-sm text-muted-foreground">
        Download je gegevens om ze te bewaren of in een rekenblad te bekijken. Alleen jouw eigen
        posten zitten erin.
      </p>

      <ul className="max-w-3xl space-y-3">
        {DOWNLOADS.map(({ href, Icon, title, text, file }) => (
          <li key={href}>
            <Card className="flex flex-wrap items-center gap-4 p-5">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-muted text-primary">
                <Icon className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1 basis-56">
                <h2 className="font-semibold">{title}</h2>
                <p className="text-sm text-muted-foreground">{text}</p>
              </div>
              <a
                href={href}
                download
                className={cn(buttonVariants({ variant: "outline", size: "sm" }), "shrink-0")}
              >
                <Download aria-hidden />
                {file} downloaden
              </a>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
