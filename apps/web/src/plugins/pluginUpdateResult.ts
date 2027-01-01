import type { combinedFrontend } from "./frontend-updates/frontendInstall";

import type {
  getUpdateEverythingToastView,
  UpdateEverythingResult,
} from "../components/sidebar/updateEverything.logic";

export type AdditionalUpdates = {
  summary?: string | undefined;
  reload?: string | undefined;
  failures?: string[];
  frontend?: NonNullable<ReturnType<typeof combinedFrontend>>;
};

export type CombinedResult = UpdateEverythingResult & {
  pluginSummary?: string | undefined;
  pluginReload?: string | undefined;
};

export function withPluginResult(
  view: ReturnType<typeof getUpdateEverythingToastView>,
  result: CombinedResult,
  appVersion: string,
): ReturnType<typeof getUpdateEverythingToastView> {
  const { pluginSummary, pluginReload } = result;
  if (!pluginSummary && !pluginReload) return view;
  const nativeSuccess =
    result.localVersion === appVersion || result.updatedServers || result.updatedProviders;
  const title = (!nativeSuccess && pluginSummary) || view?.title;
  if (!title) return view;
  const description = [nativeSuccess && pluginSummary, view?.description, pluginReload]
    .filter(Boolean)
    .join("\n");
  return { type: view?.type ?? "success", title, ...(description ? { description } : {}) };
}
