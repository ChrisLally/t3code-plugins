import * as Schema from "effect/Schema";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { usePlugins, usePluginState } from "./registry";
import type { AppearanceToggle, FrontendPlugin } from "./types";
import { qualifyContributionId } from "./validate";

export function appearanceToggles(plugins: readonly FrontendPlugin[]) {
  return plugins.flatMap((plugin) =>
    (plugin.contribute?.appearanceToggles ?? []).map((toggle) => ({
      ...toggle,
      id: "plugin." + qualifyContributionId(plugin.id, toggle.id),
      to: "/settings/appearance" as const,
    })),
  );
}

export function useAppearanceToggles() {
  return appearanceToggles(usePlugins());
}

const preferences = Schema.Record(Schema.String, Schema.Boolean);

export function useAppearancePreferences() {
  const { catalog } = usePluginState();
  return useLocalStorage(`frontend.plugins.appearance.${catalog?.installation}`, {}, preferences);
}

export function useLayoutToggle(layout: AppearanceToggle["layout"]) {
  const toggle = useAppearanceToggles().find((item) => item.layout === layout);
  const [values] = useAppearancePreferences();
  return toggle !== undefined && values[toggle.id] === true;
}
