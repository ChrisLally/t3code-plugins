import { useRouterState } from "@tanstack/react-router";
import { type ComponentType, lazy, type ReactNode, Suspense, useState } from "react";
import {
  SettingsScopeProvider,
  useSettingsScope,
} from "~/components/settings/SettingsScopeContext";
import type { SettingsScopeSearch } from "~/components/settings/settingsScope";
import { SettingsLoadingNotice, SettingsPageContainer } from "~/components/settings/settingsLayout";
import { isAppModalPage } from "~/components/sidebar/mainAppLocation";
import { Spinner } from "~/components/ui/spinner";

interface Page {
  readonly Component: ComponentType;
  /** Matches SETTINGS_DEVICE_ONLY_PATHS: the page has no environment or project picker. */
  readonly deviceOnly?: boolean;
}

// A page belongs here only if it never changes the main URL on its own. Links the user clicks
// are fine. Providers, Tools, Connections and Scheduled tasks keep their state in the URL.
const pages = {
  plugins: {
    deviceOnly: true,
    Component: lazy(() =>
      import("./manager/PluginsPanel").then((m) => ({ default: m.PluginsPanel })),
    ),
  },
  appearance: {
    deviceOnly: true,
    Component: lazy(() =>
      import("~/components/settings/AppearanceSettingsPanel").then((m) => ({
        default: m.AppearanceSettingsPanel,
      })),
    ),
  },
  keybindings: {
    Component: lazy(() =>
      import("~/components/settings/KeybindingsSettings").then((m) => ({
        default: m.KeybindingsSettingsPanel,
      })),
    ),
  },
  browser: {
    Component: lazy(() =>
      import("~/components/settings/IntegrationsSettings").then((m) => ({
        default: m.BrowserSettingsPanel,
      })),
    ),
  },
  devices: {
    Component: lazy(() =>
      import("~/components/settings/IntegrationsSettings").then((m) => ({
        default: m.DevicesSettingsPanel,
      })),
    ),
  },
  voice: {
    Component: lazy(() =>
      import("~/components/settings/VoiceSettingsPanel").then((m) => ({
        default: m.VoiceSettingsPanel,
      })),
    ),
  },
  archived: {
    Component: lazy(() =>
      import("~/components/settings/ArchivedThreadsPanel").then((m) => ({
        default: m.ArchivedThreadsPanel,
      })),
    ),
  },
  diagnostics: {
    Component: lazy(() =>
      import("~/components/settings/DiagnosticsSettings").then((m) => ({
        default: m.DiagnosticsSettingsPanel,
      })),
    ),
  },
} satisfies Record<string, Page>;

export type SettingsPageId = keyof typeof pages;

/** The Settings route applies the same checks before showing a page. */
function ScopeReady({ children }: { children: ReactNode }) {
  const { scope, connectedEnvironments, configPending } = useSettingsScope();
  if (scope.kind === "unavailable") {
    return <Notice>{scope.message}</Notice>;
  }
  if (scope.kind === "environment" && configPending) {
    return (
      <SettingsPageContainer>
        <SettingsLoadingNotice />
      </SettingsPageContainer>
    );
  }
  if (scope.kind === "environment" && connectedEnvironments.length === 0) {
    return <Notice>Reconnect {scope.label} to change its settings.</Notice>;
  }
  return children;
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <SettingsPageContainer>
      <p className="text-sm text-muted-foreground">{children}</p>
    </SettingsPageContainer>
  );
}

/** Shows a Settings page in a plugin's surface, with its own environment and project selection. */
export function SettingsPageSurface({ page, active }: { page: SettingsPageId; active: boolean }) {
  const [search, setSearch] = useState<SettingsScopeSearch>({});
  // Two copies would both answer Settings search targets and plugin update reviews.
  const covered = useRouterState({
    select: ({ matches }) => matches.some((match) => isAppModalPage(match.pathname)),
  });
  if (!Object.hasOwn(pages, page)) {
    throw new Error(
      `Settings page "${page}" cannot open as a surface. Update the plugins frontend.`,
    );
  }
  if (!active || covered) return null;
  const { Component, deviceOnly = false }: Page = pages[page];
  return (
    <SettingsScopeProvider search={search} onChange={setSearch} deviceOnly={deviceOnly}>
      {/* As in Settings: contains the fixed inputs that switches render, and resets per scope. */}
      <div
        key={JSON.stringify(search)}
        className="contain-layout flex min-h-0 min-w-0 flex-1 flex-col"
      >
        <Suspense
          fallback={
            <div className="flex flex-1 items-center justify-center">
              <Spinner />
            </div>
          }
        >
          {deviceOnly ? (
            <Component />
          ) : (
            <ScopeReady>
              <Component />
            </ScopeReady>
          )}
        </Suspense>
      </div>
    </SettingsScopeProvider>
  );
}
