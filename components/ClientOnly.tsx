"use client";

import { useSyncExternalStore, type ReactNode } from "react";

const noop = () => () => {};

// Screens depend on the viewer's local date and fetch their own data, so they skip server rendering.
export default function ClientOnly({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  return mounted ? children : null;
}
