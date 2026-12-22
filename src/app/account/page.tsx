import { Card } from "@/components/ui/card";
import { requireUser } from "@/lib/session";
import { AppHeader } from "../app-header";
import { PasswordForm } from "./form";

export const metadata = { title: "Account — Volt" };

export default async function AccountPage() {
  await requireUser();
  return (
    <div className="page mx-auto max-w-5xl px-4 py-8">
      <AppHeader active="account" />
      <Card className="max-w-3xl p-6">
        <h2 className="mb-5 font-display text-lg font-bold">Wachtwoord wijzigen</h2>
        <PasswordForm />
      </Card>
    </div>
  );
}
