/** The person asked their device for less movement: skip scripted animations. */
export const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Slows down at both ends, for things that move across the screen. */
export const EASE_MOVE = "cubic-bezier(0.645, 0.045, 0.355, 1)";
