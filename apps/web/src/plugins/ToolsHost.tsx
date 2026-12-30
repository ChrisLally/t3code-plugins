import { PluginBoundary } from "./PluginBoundary";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useState, type ComponentType, type ReactNode } from "react";

import { RenderErrorBoundary } from "~/components/RenderErrorBoundary";
import { SettingsScopeSentence } from "~/components/settings/SettingsScopeSentence";
import { ToolsSettingsPanel } from "~/components/settings/ToolsSettingsPanel";
import { Button } from "~/components/ui/button";
import { WorkspacePageContainer } from "~/components/WorkspacePageContainer";
import { useStableCallback } from "~/hooks/useStableCallback";
import { getRegisteredPlugins, usePlugins } from "./registry";
import type {
  EligibilityComponent,
  PluginToolsMcpReplacement,
  PluginToolsTab,
  FrontendPlugin,
} from "./types";
import {
  matchesToolsTabHash,
  qualifyContributionId,
  resolveToolsScopeHash as resolveToolsScopeHashForPlugins,
} from "./validate";

interface QualifiedToolsTab {
  readonly qualifiedId: string;
  readonly pluginId: string;
  readonly tab: PluginToolsTab;
}

function collectToolsTabs(plugins: readonly FrontendPlugin[]): readonly QualifiedToolsTab[] {
  return plugins.flatMap((plugin) =>
    (plugin.contribute?.toolsTabs ?? []).map((tab) => ({
      qualifiedId: qualifyContributionId(plugin.id, tab.id),
      pluginId: plugin.id,
      tab,
    })),
  );
}

function TabEligibilityBridge({
  qualifiedId,
  Eligibility,
  onChange,
}: {
  readonly qualifiedId: string;
  readonly Eligibility: EligibilityComponent;
  readonly onChange: (id: string, visible: boolean) => void;
}) {
  const handleChange = useStableCallback((visible: boolean) => {
    onChange(qualifiedId, visible);
  });
  return <Eligibility onChange={handleChange} />;
}

function ToolsWrappers({
  plugins,
  children,
}: {
  readonly plugins: readonly FrontendPlugin[];
  readonly children: ReactNode;
}) {
  const wrappers = plugins.flatMap((plugin) =>
    (plugin.contribute?.toolsWrapper ?? []).map(({ id, value: Wrapper }) => ({
      qualifiedId: qualifyContributionId(plugin.id, id),
      Wrapper,
    })),
  );
  return wrappers.reduceRight<ReactNode>((acc, { qualifiedId, Wrapper }) => {
    return (
      <RenderErrorBoundary key={qualifiedId} fallback={acc}>
        <Wrapper>{acc}</Wrapper>
      </RenderErrorBoundary>
    );
  }, children);
}

export function ToolsSettingsView({
  hash,
  navigateTab,
  plugins: supplied,
  DefaultMcpPanel = ToolsSettingsPanel,
  ScopeHeader = SettingsScopeSentence,
}: {
  readonly hash: string;
  readonly navigateTab: (nextHash: string, state?: unknown) => void;
  readonly plugins?: readonly FrontendPlugin[];
  readonly DefaultMcpPanel?: ComponentType<{ readonly showScope?: boolean }>;
  readonly ScopeHeader?: ComponentType;
}) {
  const plugins = usePlugins(supplied);
  const allTabs = collectToolsTabs(plugins);
  const mcpOwner = plugins.find((plugin) => plugin.replace?.toolsMcpPanel);
  const mcpReplacement: PluginToolsMcpReplacement | undefined = mcpOwner?.replace?.toolsMcpPanel;

  const [dynamicVisibility, setDynamicVisibility] = useState<Readonly<Record<string, boolean>>>({});
  const [mcpEligible, setMcpEligible] = useState<boolean>(() =>
    Boolean(mcpReplacement && !mcpReplacement.Eligibility),
  );

  const handleTabVisibilityChange = useStableCallback((id: string, visible: boolean) => {
    setDynamicVisibility((current) =>
      current[id] === visible ? current : { ...current, [id]: visible },
    );
  });

  const handleMcpEligibilityChange = useStableCallback((eligible: boolean) => {
    setMcpEligible(eligible);
  });

  const observers = (
    <>
      {allTabs.map(({ qualifiedId, tab, pluginId }) =>
        tab.Eligibility ? (
          <PluginBoundary
            pluginId={pluginId}
            part={tab.label + " visibility"}
            key={qualifiedId}
            fallback={null}
          >
            <TabEligibilityBridge
              qualifiedId={qualifiedId}
              Eligibility={tab.Eligibility}
              onChange={handleTabVisibilityChange}
            />
          </PluginBoundary>
        ) : null,
      )}
      {mcpOwner && mcpReplacement?.Eligibility ? (
        <PluginBoundary pluginId={mcpOwner.id} part="MCP visibility" fallback={null}>
          <mcpReplacement.Eligibility onChange={handleMcpEligibilityChange} />
        </PluginBoundary>
      ) : null}
    </>
  );

  const visibleTabs = allTabs.filter(({ qualifiedId, tab }) =>
    tab.Eligibility ? dynamicVisibility[qualifiedId] === true : true,
  );
  const useMcpReplacement = Boolean(
    mcpReplacement && (mcpReplacement.Eligibility ? mcpEligible : true),
  );

  if (visibleTabs.length === 0 && !useMcpReplacement) {
    return (
      <>
        {observers}
        <DefaultMcpPanel />
      </>
    );
  }

  const activeEntry = visibleTabs.find(({ tab }) => matchesToolsTabHash(tab, hash)) ?? null;
  const primaryTabs = visibleTabs.filter(({ tab }) => tab.group === "primary");
  const pluginTabs = visibleTabs.filter(({ tab }) => tab.group !== "primary");
  const ActiveHeader = activeEntry?.tab.Header;
  const hasTabs = visibleTabs.length > 0;

  const mcpBody =
    useMcpReplacement && mcpReplacement ? (
      <RenderErrorBoundary
        resetKeys={[hash, hasTabs]}
        fallback={<DefaultMcpPanel showScope={!hasTabs} />}
      >
        <mcpReplacement.Component
          Original={DefaultMcpPanel}
          hash={hash}
          hasTabs={hasTabs}
          navigateTab={navigateTab}
        />
      </RenderErrorBoundary>
    ) : (
      <DefaultMcpPanel showScope={!hasTabs} />
    );

  if (!hasTabs) {
    return (
      <>
        {observers}
        {mcpBody}
      </>
    );
  }

  return (
    <>
      {observers}
      <div className="scrollbar-gutter-both max-h-1/2 shrink-0 overflow-y-auto">
        <WorkspacePageContainer className="gap-3 pb-0">
          {activeEntry && ActiveHeader ? (
            <PluginBoundary
              pluginId={activeEntry.pluginId}
              part={activeEntry.tab.label + " header"}
              fallback={<ScopeHeader />}
            >
              <ActiveHeader />
            </PluginBoundary>
          ) : (
            <ScopeHeader />
          )}
          <div className="border-b" />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={activeEntry ? "ghost" : "secondary"}
              aria-pressed={!activeEntry}
              onClick={() => navigateTab("")}
            >
              MCP servers
            </Button>
            {primaryTabs.map(({ qualifiedId, tab }) => {
              const selected = activeEntry?.qualifiedId === qualifiedId;
              return (
                <Button
                  key={qualifiedId}
                  size="sm"
                  variant={selected ? "secondary" : "ghost"}
                  aria-pressed={selected}
                  onClick={() => navigateTab(tab.hashSegment)}
                >
                  {tab.label}
                </Button>
              );
            })}
            {pluginTabs.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 border-s ps-2">
                {pluginTabs.map(({ qualifiedId, tab }) => {
                  const selected = activeEntry?.qualifiedId === qualifiedId;
                  return (
                    <Button
                      key={qualifiedId}
                      size="sm"
                      variant={selected ? "secondary" : "ghost"}
                      aria-pressed={selected}
                      onClick={() => navigateTab(tab.hashSegment)}
                    >
                      {tab.label}
                    </Button>
                  );
                })}
              </div>
            ) : null}
          </div>
          <div className="border-b" />
        </WorkspacePageContainer>
      </div>
      {activeEntry ? (
        <PluginBoundary
          pluginId={activeEntry.pluginId}
          part={activeEntry.tab.label + " tab"}
          key={activeEntry.qualifiedId}
          resetKeys={[hash]}
          fallback={
            <WorkspacePageContainer>
              <p role="alert">{`Could not load ${activeEntry.tab.label}. Switch tabs or reopen Settings to retry.`}</p>
            </WorkspacePageContainer>
          }
        >
          <activeEntry.tab.Component hash={hash} navigateTab={navigateTab} />
        </PluginBoundary>
      ) : (
        mcpBody
      )}
    </>
  );
}

function ToolsSettingsRouteContent({ plugins }: { readonly plugins: readonly FrontendPlugin[] }) {
  const hash = useLocation({ select: (location) => location.hash });
  const navigate = useNavigate();
  const navigateTab = useStableCallback((nextHash: string, state?: unknown) => {
    void navigate({
      search: true,
      hash: nextHash,
      replace: true,
      resetScroll: false,
      hashScrollIntoView: false,
      ...(state !== undefined ? { state: state as never } : {}),
    });
  });

  return <ToolsSettingsView hash={hash} navigateTab={navigateTab} plugins={plugins} />;
}

export function ToolsSettingsHost({
  plugins: supplied,
}: {
  readonly plugins?: readonly FrontendPlugin[];
}) {
  const plugins = usePlugins(supplied);
  return (
    <ToolsWrappers plugins={plugins}>
      <ToolsSettingsRouteContent plugins={plugins} />
    </ToolsWrappers>
  );
}

export function resolveToolsScopeHash(location: {
  readonly pathname: string;
  readonly hash: string;
}): string {
  return resolveToolsScopeHashForPlugins(location, getRegisteredPlugins());
}
