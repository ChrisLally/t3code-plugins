import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { type SettingsPageId, SettingsPageSurface } from "./SettingsPageSurface";

it("mounts a known page only in a visible surface that Settings does not cover", async () => {
  const root = createRootRoute();
  const router = createRouter({
    routeTree: root.addChildren(
      ["/$environmentId/$threadId", "/settings/plugins"].map((path) =>
        createRoute({ getParentRoute: () => root, path }),
      ),
    ),
    history: createMemoryHistory({ initialEntries: ["/environment/thread"] }),
  });
  await router.load();
  const read = (active: boolean, page: SettingsPageId = "plugins") =>
    renderToStaticMarkup(
      <RouterContextProvider router={router}>
        <SettingsPageSurface page={page} active={active} />
      </RouterContextProvider>,
    );
  expect(read(true)).not.toBe("");
  expect(read(false)).toBe("");
  expect(() => read(true, "toString" as SettingsPageId)).toThrow("cannot open as a surface");
  await router.navigate({ href: "/settings/plugins" });
  expect(read(true)).toBe("");
});
