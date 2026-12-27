import type { ClerkProviderProps } from "@clerk/electron/react";

// Clerk's default post-sign-out navigation reloads the renderer, discarding
// independent plugin sessions. Let Clerk finish signing out in place.
const afterSignOutUrl = "/__desktop/t3-signed-out";

type Navigate = NonNullable<ClerkProviderProps["routerPush"]>;

const navigate: Navigate = (to, options) => {
  if (to !== afterSignOutUrl) options?.windowNavigate(to);
};

const pathSegments = (path: string) =>
  new URL(path, window.location.href).pathname.split("/").filter(Boolean).join("/");

// Path-routed Clerk components mounted inline try to replace Desktop's hash route with the
// same route as a real path, which would reload the renderer. Stay on the hash route.
const replace: Navigate = (to, options) => {
  const { hash } = window.location;
  if (hash.startsWith("#/") && pathSegments(to) === pathSegments(hash.slice(1))) return;
  return navigate(to, options);
};

export const desktopClerkNavigation = {
  afterSignOutUrl,
  afterMultiSessionSingleSignOutUrl: afterSignOutUrl,
  routerPush: navigate,
  routerReplace: replace,
};
