"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { currentSubscription, deviceLabel, isApplePhone, madeWith, subscribe } from "../push-client";
import { showToast } from "../toaster";
import { addDevice, removeDevice, sendTest } from "./reminder-actions";

type Support = "checking" | "ok" | "install" | "none" | "blocked";

/** Turns reminders on or off for the device in your hand, and lists the others. */
export function DeviceSwitch({
  publicKey,
  devices,
}: {
  publicKey: string;
  devices: { endpoint: string; label: string }[];
}) {
  const [support, setSupport] = useState<Support>("checking");
  const [mine, setMine] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"on" | "off" | "test" | null>(null);
  const [, start] = useTransition();
  const on = mine !== null && devices.some((d) => d.endpoint === mine);
  const others = devices.filter((d) => d.endpoint !== mine);

  useEffect(() => {
    void (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        // On an iPhone only an app on the home screen may notify.
        const installed = window.matchMedia("(display-mode: standalone)").matches;
        return setSupport(isApplePhone() && !installed ? "install" : "none");
      }
      if (Notification.permission === "denied") return setSupport("blocked");
      const subscription = await currentSubscription().catch(() => null);
      if (subscription && madeWith(subscription, publicKey)) setMine(subscription.endpoint);
      setSupport("ok");
    })();
  }, [publicKey]);

  // Not in a transition: that would hold back the refreshed page while the
  // browser asks its question.
  const run = async (what: "on" | "off" | "test", work: () => Promise<string | undefined | void>, failed: string) => {
    setError(null);
    setBusy(what);
    try {
      const problem = await work();
      if (problem) setError(problem);
    } catch {
      setError(failed);
    } finally {
      setBusy(null);
    }
  };

  const turnOn = () =>
    run(
      "on",
      async () => {
        const answer = await Notification.requestPermission();
        if (answer === "denied") return setSupport("blocked");
        if (answer !== "granted") return "Geef Volt toestemming voor meldingen om ze te krijgen.";
        const subscription = await subscribe(publicKey);
        const { endpoint, keys } = subscription.toJSON();
        const { error } = await addDevice({
          endpoint: endpoint ?? "",
          p256dh: keys?.p256dh ?? "",
          auth: keys?.auth ?? "",
          label: deviceLabel(),
        });
        if (error) {
          await subscription.unsubscribe();
          return error;
        }
        setMine(subscription.endpoint);
      },
      "Aanzetten lukte niet. Controleer je verbinding en probeer het opnieuw.",
    );

  const turnOff = () =>
    run(
      "off",
      async () => {
        if (mine) await removeDevice(mine);
        await (await currentSubscription())?.unsubscribe();
        setMine(null);
      },
      "Uitzetten lukte niet. Probeer het opnieuw.",
    );

  const test = () =>
    run(
      "test",
      async () => {
        if (!mine) return;
        const { error } = await sendTest(mine);
        if (error) return error;
        showToast({ tone: "success", message: "Melding verstuurd, ze kan elk moment binnenkomen" });
      },
      "De melding kon niet verstuurd worden. Probeer het opnieuw.",
    );

  return (
    <div className="space-y-4">
      {support === "install" ? (
        <p className="max-w-prose text-sm">
          Op een iPhone of iPad werkt dit alleen als Volt op je beginscherm staat. Tik in Safari op de deelknop, kies
          “Zet op beginscherm”, open Volt daar en kom terug naar deze pagina.
        </p>
      ) : support === "none" ? (
        <p className="max-w-prose text-sm">Deze browser kan geen meldingen tonen. Probeer het op je gsm of in een andere browser.</p>
      ) : support === "blocked" ? (
        <p className="max-w-prose text-sm">
          Meldingen van Volt zijn geblokkeerd op dit toestel. Sta ze toe in de instellingen van je browser of app en
          open deze pagina opnieuw.
        </p>
      ) : on ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-sm font-medium">Aan op dit toestel</p>
          <Button type="button" variant="outline" size="sm" disabled={busy !== null} onClick={test}>
            {busy === "test" ? "Bezig…" : "Stuur een test"}
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={busy !== null} onClick={turnOff}>
            {busy === "off" ? "Bezig…" : "Uitzetten"}
          </Button>
        </div>
      ) : (
        <Button type="button" disabled={support === "checking" || busy !== null} onClick={turnOn}>
          <Bell aria-hidden />
          {busy === "on" ? "Bezig…" : "Aanzetten op dit toestel"}
        </Button>
      )}
      {error ? (
        <p role="alert" className="text-sm text-[var(--color-negative)]">
          {error}
        </p>
      ) : null}

      {support !== "checking" && others.length > 0 ? (
        <div>
          <p className="text-sm text-muted-foreground">{on ? "Ook aan op" : "Aan op"}</p>
          <ul className="mt-1 divide-y divide-border border-y border-border">
            {others.map((d) => (
              <li key={d.endpoint} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                {d.label}
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`${d.label} weghalen`}
                  onClick={() => start(() => removeDevice(d.endpoint))}
                >
                  <X />
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
