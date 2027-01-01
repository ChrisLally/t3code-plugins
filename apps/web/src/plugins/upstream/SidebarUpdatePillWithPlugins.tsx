import { useNavigate } from "@tanstack/react-router";
import type { DesktopUpdateState } from "@t3tools/contracts/ipc";
import { useMessages } from "gt-react";
import { BlocksIcon } from "lucide-react";
import type { useUpdateEverything } from "../../components/sidebar/useUpdateEverything";
import { SidebarUpdatePill } from "../../components/sidebar/SidebarUpdatePill";
import { showUpdateEverythingResult } from "../../components/sidebar/updateEverythingRun";
import { Button } from "../../components/ui/button";
import { SidebarMenuItem } from "../../components/ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../../components/ui/tooltip";
import { requestConfirmDialog } from "../../confirmDialog";
import { checkPluginUpdates } from "../automaticUpdates";
import { FrontendReleaseNotes } from "../frontend-updates/FrontendReleaseNotes";
import { startInstaller, useInstall, combinedFrontend } from "../frontend-updates/frontendInstall";
import { checkFrontendUpdate, useFrontendUpdate } from "../frontend-updates/frontendUpdates";
import { useSidebarPluginUpdates } from "./sidebarPluginUpdates";

type UpdateContext = {
  state: DesktopUpdateState | null;
  localVersion: string | null;
  nativeUpdates: ReturnType<typeof useUpdateEverything>;
  allowed: boolean;
  confirming: boolean;
  close: () => void;
};

export function SidebarUpdatePillWithPlugins() {
  const extend = useUpdateExtension();
  return <SidebarUpdatePill extend={extend} />;
}

export type SidebarUpdateExtension = ReturnType<typeof useUpdateExtension>;

function useUpdateExtension() {
  const navigate = useNavigate();
  const messages = useMessages();
  const plugins = useSidebarPluginUpdates();
  const frontend = useFrontendUpdate((s) => s.available);
  const managed = useFrontendUpdate((s) => s.kind === "managed");
  const notes = useFrontendUpdate((s) => s.notes);
  const progress = useInstall((s) => s.progress);

  return ({ state, localVersion, nativeUpdates, allowed, confirming, close }: UpdateContext) => {
    const { hasUpdates, summary } = nativeUpdates;
    const presentation = plugins.presentation(
      hasUpdates || localVersion !== null ? summary : null,
      hasUpdates,
    );
    const combined =
      confirming && frontend && managed && allowed
        ? combinedFrontend(frontend, localVersion, state)
        : null;
    const review = () => {
      close();
      void navigate({ to: "/settings/plugins" });
    };
    const details =
      plugins.review || (frontend && combined) ? (
        <>
          {plugins.review && (
            <Button variant="outline" size="sm" onClick={review}>
              {plugins.reviewLabel}
            </Button>
          )}
          {frontend && combined && (
            <FrontendReleaseNotes embedded version={frontend} notes={notes} />
          )}
        </>
      ) : null;
    return {
      separateReview: presentation.separateReview,
      updates: {
        ...nativeUpdates,
        hasUpdates: presentation.combined,
        summary: presentation.summary,
        async run(options: Parameters<typeof nativeUpdates.run>[0]) {
          if (plugins.included && !allowed) return;
          const pluginResult = plugins.included ? await plugins.apply() : undefined;
          if (
            pluginResult &&
            ((!hasUpdates && localVersion === null && !combined) ||
              (pluginResult.failures.length && !(await requestConfirmDialog(pluginResult.prompt))))
          ) {
            showUpdateEverythingResult(
              {
                localVersion: null,
                updatedServers: 0,
                updatedProviders: 0,
                restarting: [],
                failures: pluginResult.failures,
                pluginSummary: pluginResult.summary,
                pluginReload: pluginResult.reload,
              },
              messages,
            );
            return;
          }
          if (!pluginResult && !combined) return nativeUpdates.run(options);
          return nativeUpdates.run({
            ...options,
            additional: {
              summary: pluginResult?.summary,
              reload: pluginResult?.reload,
              failures: pluginResult?.failures ?? [],
              ...(combined ? { frontend: combined } : {}),
            },
          });
        },
      },
      failed: plugins.failed,
      confirmation: plugins.confirmation,
      progress,
      percent: progress ? Number(progress.match(/(\d+)%/)?.[1]) || null : null,
      standalone: frontend
        ? {
            label: `Update plugins frontend to ${frontend}`,
            start: startInstaller,
            preview: notes.releaseNotes.some((note) => note.items.length > 0) ? (
              <FrontendReleaseNotes version={frontend} notes={notes} />
            ) : null,
          }
        : null,
      notes: [
        ...plugins.notes,
        ...(frontend
          ? [
              combined
                ? `Update the plugins frontend to ${frontend}.`
                : `Update the plugins frontend to ${frontend} after T3 Code finishes. Use this same sidebar button or Settings → About.`,
            ]
          : []),
      ],
      details,
      preview: plugins.available ? (
        <p className="whitespace-pre-line">{presentation.summary}</p>
      ) : null,
      shortcut:
        plugins.review && !progress ? (
          <SidebarMenuItem
            data-sidebar-update=""
            className="ms-auto shrink-0 [[data-sidebar-update]+&]:ms-0"
          >
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon-sm-pill"
                    aria-label={plugins.reviewLabel}
                    onClick={review}
                  />
                }
              >
                <BlocksIcon />
              </TooltipTrigger>
              <TooltipPopup side="top">{plugins.reviewLabel}</TooltipPopup>
            </Tooltip>
          </SidebarMenuItem>
        ) : null,
      check() {
        void checkFrontendUpdate();
        if (allowed) return checkPluginUpdates();
      },
    };
  };
}
