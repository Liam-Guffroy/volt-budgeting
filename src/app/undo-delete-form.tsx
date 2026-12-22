"use client";

import { restoreDeleted } from "./actions";
import { markUndo } from "./motion/animated-list";
import { showToast } from "./toaster";

/**
 * A delete button's form that offers "Ongedaan maken" afterwards: the delete
 * action returns an undo token, the toast sends it back to restoreDeleted.
 */
export function UndoDeleteForm({
  action,
  id,
  label,
  children,
}: {
  action: (formData: FormData) => Promise<string | null>;
  id: number;
  /** What was deleted, for the toast: "Boodschappen". */
  label: string;
  children: React.ReactNode;
}) {
  async function remove(formData: FormData) {
    const token = await action(formData);
    if (!token) return;
    showToast({
      message: `“${label}” verwijderd`,
      action: {
        label: "Ongedaan maken",
        run: async () => {
          markUndo();
          const ok = await restoreDeleted(token);
          showToast(
            ok
              ? { message: `“${label}” is terug`, tone: "success" }
              : { message: `“${label}” kon niet terugkomen`, tone: "danger" },
          );
        },
      },
    });
  }

  return (
    <form action={remove}>
      <input type="hidden" name="id" value={id} />
      {children}
    </form>
  );
}
