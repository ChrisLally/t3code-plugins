import { afterEach, expect, it, vi } from "vite-plus/test";

import { desktopClerkNavigation } from "./clerkNavigation";

afterEach(() => vi.unstubAllGlobals());

function visit(href: string) {
  vi.stubGlobal("window", { location: new URL(href) });
  return vi.fn();
}

it.each([
  ["https://app.test/#/settings/tools", "/settings/tools"],
  ["https://app.test/#/settings/tools?q=a%20b", "/settings/tools?q=a+b"],
  ["https://app.test/#/env/a%20b/", "/env/a%20b"],
])("keeps the hash route %s when Clerk converts it to a path", (href, to) => {
  const windowNavigate = visit(href);
  void desktopClerkNavigation.routerReplace(to, { windowNavigate });
  expect(windowNavigate).not.toHaveBeenCalled();
});

it("still follows other replacements and every push", () => {
  const windowNavigate = visit("https://app.test/#/settings/tools");
  void desktopClerkNavigation.routerReplace("/sign-in", { windowNavigate });
  void desktopClerkNavigation.routerPush("/settings/tools", { windowNavigate });
  expect(windowNavigate.mock.calls).toEqual([["/sign-in"], ["/settings/tools"]]);
});

it("finishes signing out without leaving the renderer", () => {
  const windowNavigate = visit("https://app.test/#/settings/tools");
  const { afterSignOutUrl, afterMultiSessionSingleSignOutUrl, routerPush, routerReplace } =
    desktopClerkNavigation;
  expect(afterMultiSessionSingleSignOutUrl).toBe(afterSignOutUrl);
  void routerPush(afterSignOutUrl, { windowNavigate });
  void routerReplace(afterSignOutUrl, { windowNavigate });
  expect(windowNavigate).not.toHaveBeenCalled();
});
