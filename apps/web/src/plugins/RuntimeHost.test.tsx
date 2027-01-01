import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { useComposerDraftStore } from "~/composerDraftStore";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vite-plus/test";
import { startMainAppLocationTracking } from "~/components/sidebar/mainAppLocation";
import * as registry from "./registry";
import { RuntimeHost } from "./RuntimeHost";

it("scopes a runtime to the main server chat, including under Settings", async () => {
  const root = createRootRoute();
  const routes = ["/$environmentId/$threadId", "/settings", "/draft/$draftId", "/"].map((path) =>
    createRoute({ getParentRoute: () => root, path }),
  );
  const router = createRouter({
    routeTree: root.addChildren(routes),
    history: createMemoryHistory({ initialEntries: ["/first/thread"] }),
  });
  await router.load();
  using _plugins = vi.spyOn(registry, "usePlugins").mockReturnValue([
    {
      id: "probe",
      Runtime: ({ activeThread }) =>
        activeThread ? activeThread.environmentId + "/" + activeThread.threadId : "none",
    },
  ]);
  const read = () => renderToStaticMarkup(<RuntimeHost router={router} />);
  expect(read()).toBe("first/thread");
  await router.navigate({ href: "/second/thread" });
  expect(read()).toBe("second/thread");
  using _tracking = { [Symbol.dispose]: startMainAppLocationTracking(router) };
  await router.navigate({ href: "/settings" });
  expect(read()).toBe("second/thread");
  await router.navigate({ href: "/draft/new" });
  expect(read()).toBe("none");
  using _redirect = vi
    .spyOn(useComposerDraftStore.getInitialState(), "getPromotedDraftRedirect")
    .mockReturnValue({
      environmentId: EnvironmentId.make("second"),
      threadId: ThreadId.make("promoted"),
    });
  expect(read()).toBe("second/promoted");
  await router.navigate({ href: "/" });
  expect(read()).toBe("none");
});
