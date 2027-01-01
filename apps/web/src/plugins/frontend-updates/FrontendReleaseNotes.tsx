import { ReleaseNotesCard } from "../../components/sidebar/SidebarUpdateReleaseNotes";
import { requestConfirmDialog } from "../../confirmDialog";
import { frontendReleaseUrl, repo, type FrontendNotes } from "./frontendUpdates";

export function FrontendReleaseNotes({
  version,
  notes,
  embedded = false,
}: {
  version: string;
  notes: FrontendNotes;
  embedded?: boolean;
}) {
  return (
    <ReleaseNotesCard
      title="Plugins frontend update"
      version={version}
      notes={notes}
      repository={repo}
      releaseUrlFor={frontendReleaseUrl}
      shell={window.desktopBridge}
      embedded={embedded}
    />
  );
}

export function confirmFrontendUpdate(version: string, notes: FrontendNotes) {
  return requestConfirmDialog(`Install the latest plugins frontend (${version} or newer)?`, {
    details: <FrontendReleaseNotes version={version} notes={notes} embedded />,
  });
}
