"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pencil, Trash2 } from "lucide-react";
import {
  createCategory,
  deleteCategory,
  linkCategory,
  renameCategory,
  type FormState,
} from "../actions";
import { LetterTile } from "../letter-tile";
import { SubmitLabel, useJustSaved, useShakeOnError } from "../form-feedback";
import { DraggableName } from "./drag";

const initial: FormState = {};

/**
 * "Put this name in that category", with suggestions for both fields. Tapping
 * a name under "Nog zonder categorie" fills the name and moves on to the
 * category.
 */
export function CategoryLinker({
  names,
  categories,
  loose,
  anyLinked,
}: {
  names: string[];
  categories: string[];
  loose: string[];
  /** Whether any name is in a category (and could be dragged back here). */
  anyLinked: boolean;
}) {
  const [state, formAction, pending] = useActionState(linkCategory, initial);
  const saved = useJustSaved(state);
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const categoryRef = useRef<HTMLInputElement>(null);
  useShakeOnError(state, { name: nameRef });
  const [name, setName] = useState("");
  const ids = { name: useId(), category: useId(), names: useId(), categories: useId() };

  useEffect(() => {
    if (state.ok) {
      formRef.current?.reset();
      setName("");
    }
  }, [state]);

  return (
    <>
      <form
        ref={formRef}
        action={formAction}
        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      >
        <div className="space-y-2">
          <Label htmlFor={ids.name}>Naam</Label>
          <Input
            ref={nameRef}
            id={ids.name}
            name="name"
            list={ids.names}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="bv. Lidl"
            autoComplete="off"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={ids.category}>Hoort bij</Label>
          <Input
            ref={categoryRef}
            id={ids.category}
            name="category"
            list={ids.categories}
            placeholder="bv. Boodschappen"
            autoComplete="off"
          />
        </div>
        <Button type="submit" disabled={pending}>
          <SubmitLabel pending={pending} saved={saved} idle="Koppelen" done="Gekoppeld" />
        </Button>
        {state.error ? (
          <p className="text-sm text-[var(--color-negative)] sm:col-span-3">{state.error}</p>
        ) : null}
        <datalist id={ids.names}>
          {names.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <datalist id={ids.categories}>
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </form>

      {loose.length > 0 || anyLinked ? (
        // Dropping a name here takes it out of its category.
        <div data-drop-target data-category="" className="-mx-3 mt-6 rounded-2xl px-3 py-2">
          <p className="mb-2 text-sm text-muted-foreground">Nog zonder categorie</p>
          {loose.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Sleep een naam hierheen om hem uit zijn categorie te halen.
            </p>
          ) : null}
          <ul className="flex flex-wrap gap-2">
            {loose.slice(0, 24).map((n) => (
              <li key={n}>
                <DraggableName name={n} from={null}>
                  <button
                    type="button"
                    onClick={() => {
                      setName(n);
                      categoryRef.current?.focus();
                    }}
                    className="press h-9 rounded-full pointer-coarse:h-11 border border-border bg-card px-3.5 text-sm hover:bg-muted"
                  >
                    {n}
                  </button>
                </DraggableName>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  );
}

/** A small "add a name" field at the bottom of one category's card. */
export function AddToCategory({ category, names }: { category: string; names: string[] }) {
  const [state, formAction, pending] = useActionState(linkCategory, initial);
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useShakeOnError(state, { name: nameRef });
  const list = useId();

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="mt-4 flex gap-2">
      <input type="hidden" name="category" value={category} />
      <Input
        ref={nameRef}
        name="name"
        list={list}
        placeholder="Naam toevoegen"
        aria-label={`Naam toevoegen aan ${category}`}
        autoComplete="off"
        className="h-10"
      />
      <Button type="submit" variant="outline" size="sm" className="h-10" disabled={pending}>
        Voeg toe
      </Button>
      <datalist id={list}>
        {names.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
      {state.error ? (
        <p className="sr-only" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

/** "Nieuwe categorie": an empty category to drag names into. */
export function NewCategory() {
  const [state, formAction, pending] = useActionState(createCategory, initial);
  const saved = useJustSaved(state);
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useShakeOnError(state, { name: nameRef });

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={formAction} className="max-w-md space-y-2">
      <div className="flex gap-2">
        <Input
          ref={nameRef}
          name="name"
          placeholder="Nieuwe categorie, bv. Vrije tijd"
          aria-label="Naam van de nieuwe categorie"
          autoComplete="off"
          className="h-10"
        />
        <Button type="submit" variant="outline" size="sm" className="h-10" disabled={pending}>
          <SubmitLabel pending={pending} saved={saved} idle="Maken" done="Gemaakt" />
        </Button>
      </div>
      {state.error ? (
        <p className="text-sm text-[var(--color-negative)]" role="alert">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

/**
 * A category card's title, with a pencil to rename it and, when it has no
 * budget, a bin to remove it (its names count as themselves again).
 */
export function CategoryTitle({
  label,
  summary,
  budget,
}: {
  label: string;
  summary: string;
  budget: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [state, formAction, pending] = useActionState(renameCategory, initial);
  const nameRef = useRef<HTMLInputElement>(null);
  const pencilRef = useRef<HTMLButtonElement>(null);
  useShakeOnError(state, { name: nameRef });

  // Saved: back to the title (which now shows the new name).
  useEffect(() => {
    if (state.ok) setEditing(false);
  }, [state]);

  useEffect(() => {
    if (editing) nameRef.current?.select();
  }, [editing]);

  if (editing) {
    return (
      <form
        action={formAction}
        className="space-y-2"
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setEditing(false);
            requestAnimationFrame(() => pencilRef.current?.focus());
          }
        }}
      >
        <input type="hidden" name="from" value={label} />
        <Input
          ref={nameRef}
          name="name"
          defaultValue={label}
          aria-label={`Nieuwe naam voor ${label}`}
          autoComplete="off"
          className="h-10"
        />
        {state.error ? (
          <p className="text-sm text-[var(--color-negative)]" role="alert">
            {state.error}
          </p>
        ) : budget ? (
          <p className="text-xs text-muted-foreground">Het budget krijgt de nieuwe naam mee.</p>
        ) : null}
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Opslaan…" : "Opslaan"}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
            Annuleer
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <LetterTile name={label} />
      <div className="min-w-0 flex-1">
        <h3 className="truncate font-semibold">{label}</h3>
        <p className="text-xs text-muted-foreground">{summary}</p>
      </div>
      <div className="flex items-center gap-1">
        <Button
          ref={pencilRef}
          type="button"
          size="icon"
          variant="ghost"
          aria-label={`${label} hernoemen`}
          onClick={() => setEditing(true)}
        >
          <Pencil />
        </Button>
        {budget ? null : (
          <form action={deleteCategory}>
            <input type="hidden" name="category" value={label} />
            <Button type="submit" size="icon" variant="ghost" aria-label={`${label} verwijderen`}>
              <Trash2 />
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
