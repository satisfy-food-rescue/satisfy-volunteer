import { useState } from "react";

/**
 * True once `value` has turned from false to true while the component was on
 * screen, and false again when it turns back. Tells a change the volunteer
 * just made (a booking going through) apart from a page that loaded that way,
 * so only the change is animated.
 */
export function useBecameTrue(value: boolean): boolean {
  const [previous, setPrevious] = useState(value);
  const [became, setBecame] = useState(false);
  // Adjusting state while rendering, React's pattern for reacting to a prop
  // change without an effect and an extra paint.
  if (previous !== value) {
    setPrevious(value);
    setBecame(value);
  }
  return became;
}
