import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vite-plus/test";
import { PluginAppearanceRows } from "./PluginAppearanceRows";
import { searchSettings } from "~/components/settings/settingsSearch";
import { useAppearancePreferences, useAppearanceToggles, useLayoutToggle } from "./appearance";
import * as registry from "./registry";
import type { FrontendPlugin } from "./types";
import { validatePlugins } from "./validate";

const sample: FrontendPlugin = {
  id: "sample",
  contribute: {
    appearanceToggles: [
      {
        id: "pin",
        title: "Pin settings search",
        description: "Keep search visible.",
        searchTerms: ["sticky"],
        layout: "settingsSidebar.fixedSearch",
      },
    ],
  },
};

afterEach(() => vi.restoreAllMocks());

it("keeps the saved option but drops its layout and search result when disabled", () => {
  const active = vi.spyOn(registry, "usePlugins").mockReturnValue([sample]);
  const state = vi.spyOn(registry, "usePluginState");
  const installation = (id: string) =>
    state.mockReturnValue({
      rows: [],
      busy: false,
      catalog: { installation: id, entries: [], root: "/" },
    });
  installation("first");
  let enable: () => void = () => {
    throw Error("Missing setting");
  };
  function Probe() {
    const results = searchSettings("sticky", useAppearanceToggles());
    const [, setValues] = useAppearancePreferences();
    const pinned = useLayoutToggle("settingsSidebar.fixedSearch");
    const item = results[0];
    if (!item) return pinned ? "still pinned" : "absent";
    enable = () => setValues({ [item.id]: true });
    return `${item.to}#${item.id} ${pinned}`;
  }
  const render = () => renderToStaticMarkup(<Probe />);
  const path = "/settings/appearance#plugin.sample.pin";
  expect(render()).toBe(path + " false");
  const dialog = () => renderToStaticMarkup(<PluginAppearanceRows plugin={sample} />);
  expect(dialog()).toContain('aria-checked="false"');
  enable();
  expect(dialog()).toContain('aria-checked="true"');
  expect(renderToStaticMarkup(<PluginAppearanceRows plugin={{ id: "other" }} />)).toBe("");
  expect(render()).toBe(path + " true");
  active.mockReturnValue([]);
  expect(render()).toBe("absent");
  active.mockReturnValue([sample]);
  expect(render()).toBe(path + " true");
  installation("second");
  expect(render()).toBe(path + " false");
});

it("rejects competing layout owners and malformed search terms", () => {
  expect(() => validatePlugins([sample, { ...sample, id: "other" }])).toThrow(
    /settingsSidebar.fixedSearch.*sample.pin.*other.pin/,
  );
  const invalid = JSON.parse(JSON.stringify(sample));
  invalid.contribute.appearanceToggles[0].searchTerms = [42];
  expect(() => validatePlugins([invalid])).toThrow(/Invalid appearance toggle/);
});
