import { getAccount, requireUser } from "@/lib/session";
import { AppHeader } from "../app-header";
import { AdminCard } from "../beheer/admin-card";
import { FoldCard } from "../fold-card";
import { ConnectorCard } from "./connector-card";
import { FeedCard } from "./feed-card";
import { PasswordForm } from "./form";
import { ReminderCard } from "./reminder-card";

export const metadata = { title: "Account — Volt" };

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ wachtwoord?: string; verwijder?: string }>;
}) {
  const userId = await requireUser();
  const [account, params] = await Promise.all([getAccount(), searchParams]);
  return (
    <div className="page mx-auto max-w-5xl px-4 py-8">
      <AppHeader active="account" />
      <div className="space-y-6">
        <ReminderCard userId={userId} />
        <FeedCard userId={userId} />
        <ConnectorCard userId={userId} />
        <FoldCard id="wachtwoord" title="Wachtwoord wijzigen">
          <PasswordForm />
        </FoldCard>
        {account?.isAdmin ? <AdminCard admin={account} params={params} /> : null}
      </div>
    </div>
  );
}
