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

export async function runWithPluginUpdates({
  applyPlugins,
  allowed,
  hasNativeUpdates,
  frontend,
  confirm,
  showResult,
  runNative,
}: {
  applyPlugins:
    | (() => Promise<{
        summary: string | undefined;
        reload: string | undefined;
        failures: string[];
        prompt: string;
      }>)
    | null;
  allowed: boolean;
  hasNativeUpdates: boolean;
  frontend: ReturnType<typeof combinedFrontend>;
  confirm: (prompt: string) => Promise<boolean> | undefined;
  showResult: (result: CombinedResult) => void;
  runNative: (additional?: AdditionalUpdates) => Promise<void>;
}) {
  if (!applyPlugins) return runNative(frontend ? { frontend } : undefined);
  if (!allowed) return;
  const { summary, reload, failures, prompt } = await applyPlugins();
  const hasRemaining = hasNativeUpdates || frontend !== null;
  if (!hasRemaining || (failures.length && !(await confirm(prompt)))) {
    showResult({
      localVersion: null,
      updatedServers: 0,
      updatedProviders: 0,
      restarting: [],
      failures,
      pluginSummary: summary,
      pluginReload: reload,
    });
    return;
  }
  return runNative({ summary, reload, failures, ...(frontend ? { frontend } : {}) });
}
