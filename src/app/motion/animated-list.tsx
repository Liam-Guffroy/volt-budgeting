"use client";

import { Component, createRef } from "react";
import { cn } from "@/lib/utils";
import { calm, EASE_MOVE } from "./calm";

type Places = Map<HTMLElement, { top: number; height: number }>;

/** More than this coming or going at once is another list, not an edit. */
const MANY = 4;

let undoneAt = 0;
/** Call when a delete is undone: the row then comes back the way it left. */
export function markUndo() {
  undoneAt = Date.now();
}

/**
 * A `<ul>` whose rows move instead of jump: a new row grows in while the others
 * make room, a deleted one slides out, and another order lets every row glide to
 * its new place. Rows need a stable `key`. Give the list itself a `key` for
 * whatever it is a list of (the month), so switching to another list is instant.
 *
 * A class, because only getSnapshotBeforeUpdate sees where rows were just
 * before a change.
 */
export class AnimatedList extends Component<{ className?: string; children: React.ReactNode }> {
  private list = createRef<HTMLUListElement>();

  private rows() {
    return Array.from(this.list.current?.children ?? []).filter(
      (el): el is HTMLElement => el instanceof HTMLElement && el.dataset.ghost === undefined,
    );
  }

  getSnapshotBeforeUpdate(): Places {
    return new Map(this.rows().map((el) => [el, { top: el.offsetTop, height: el.offsetHeight }]));
  }

  componentDidUpdate(_props: unknown, _state: unknown, before: Places) {
    const list = this.list.current;
    // Nothing to see in a folded or hidden list.
    if (!list || list.offsetHeight === 0 || calm()) return;
    const rows = this.rows();
    const added = rows.filter((el) => !before.has(el));
    const gone = [...before].filter(([el]) => !el.isConnected);

    for (const el of rows) {
      const old = before.get(el);
      const by = old ? old.top - el.offsetTop : 0;
      if (by !== 0) {
        el.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], {
          duration: 240,
          easing: EASE_MOVE,
        });
      }
    }

    if (added.length <= MANY) {
      const from = Date.now() - undoneAt < 5000 ? "translateX(-32px)" : "scale(0.97)";
      for (const el of added) {
        el.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }], {
          duration: 220,
          easing: "ease-out",
        });
      }
    }

    // A deleted row is already gone from the page: a copy of it slides away.
    if (gone.length <= MANY) {
      for (const [el, { top, height }] of gone) {
        const ghost = el.cloneNode(true) as HTMLElement;
        ghost.dataset.ghost = "";
        ghost.inert = true;
        ghost.setAttribute("aria-hidden", "true");
        ghost.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
        Object.assign(ghost.style, {
          position: "absolute",
          insetInline: "0",
          top: `${top}px`,
          height: `${height}px`,
          pointerEvents: "none",
        });
        list.append(ghost);
        const done = () => ghost.remove();
        ghost
          .animate([{ opacity: 1 }, { opacity: 0, transform: "translateX(-32px)" }], {
            duration: 180,
            easing: "ease-out",
            fill: "forwards",
          })
          .finished.then(done, done);
      }
    }
  }

  render() {
    return (
      <ul ref={this.list} className={cn("relative", this.props.className)}>
        {this.props.children}
      </ul>
    );
  }
}
