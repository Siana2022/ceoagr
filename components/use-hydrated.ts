"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

// False until the page is interactive: a click before that would submit the form natively.
export const useHydrated = () => useSyncExternalStore(subscribe, () => true, () => false);
