import { requireUser } from "@/lib/session";
import { AppHeader } from "../app-header";
import { BankImport } from "./import";

export const metadata = { title: "Bank inlezen — Volt" };

/** Add one-time costs and incomes from a bank export instead of typing them. */
export default async function BankPage() {
  await requireUser();
  return (
    <div className="page mx-auto max-w-5xl px-4 py-8">
      <AppHeader active="inlezen" />
      <div className="max-w-3xl">
        <BankImport />
      </div>
    </div>
  );
}
