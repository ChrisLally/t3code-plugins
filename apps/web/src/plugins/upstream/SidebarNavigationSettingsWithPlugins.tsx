import { useNavigate } from "@tanstack/react-router";
import { SidebarNavigationSettings } from "../../components/settings/SidebarNavigationSettings";
import { ManagerPart } from "../manager/ManagerPart";
import { useSidebarActions } from "../views";

export function PluginNavigationItems({ entry }: { entry?: string | undefined }) {
  const navigate = useNavigate();
  return (
    <ManagerPart>
      {(ui) => (
        <ui.SidebarItems entry={entry} manage={() => void navigate({ to: "/settings/plugins" })} />
      )}
    </ManagerPart>
  );
}

export function SidebarNavigationSettingsWithPlugins() {
  const actions = useSidebarActions();
  return (
    <SidebarNavigationSettings
      additionalLabels={actions.visible.map(({ view }) => view.title)}
      resetLabel={actions.resetLabel}
      resetAvailable={actions.changed}
      onReset={actions.reset}
    >
      <PluginNavigationItems />
    </SidebarNavigationSettings>
  );
}
