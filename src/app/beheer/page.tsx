import { redirect } from "next/navigation";

/** Beheer is a card on the account page now; old links still get there. */
export default function AdminPage() {
  redirect("/account#beheer");
}
