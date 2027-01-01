import { usePrimaryManagedPolicy } from "~/state/managedPolicy";
import { VersionTitle } from "~/components/settings/AboutVersionTitle";
import { SettingsRow } from "~/components/settings/settingsLayout";
import { useSearchableSetting } from "~/components/settings/settingsSearch";
import { useUpdateEverythingRun } from "~/components/sidebar/updateEverythingRun";
import { Button, InlineButton } from "~/components/ui/button";
import {
  checkFrontendUpdate,
  repo,
  repoUrl,
  frontendReleaseUrl,
  runningVersion,
  useFrontendUpdate,
} from "./frontendUpdates";
import { startInstaller, useInstall } from "./frontendInstall";

export const appSectionTitle = "App (T3 Code)";

export function FrontendSectionTitle() {
  return (
    <>
      Frontend (
      <InlineButton render={<a href={repoUrl} target="_blank" rel="noreferrer noopener" />}>
        {repo}
      </InlineButton>
      )
    </>
  );
}

export function FrontendUpdateRow() {
  const setting = useSearchableSetting();
  const progress = useInstall((s) => s.progress);
  const run = useUpdateEverythingRun();
  const policy = usePrimaryManagedPolicy();
  const { available, checking, checked, error } = useFrontendUpdate();
  const id = setting("frontend-version").id;
  const title = runningVersion ? (
    <VersionTitle version={runningVersion} releaseUrl={frontendReleaseUrl(runningVersion)} />
  ) : (
    "Version"
  );
  if (policy?.limits?.updates?.mode === "off")
    return <SettingsRow id={id} title={title} description="Your organization manages updates." />;
  if (!runningVersion)
    return (
      <SettingsRow
        id={id}
        title={title}
        description="Source build. Pull the latest changes with Git and rebuild the frontend."
      />
    );
  return (
    <SettingsRow
      id={id}
      title={title}
      description={
        error
          ? "Could not check for updates. " + error
          : available
            ? "Update " + available + " available."
            : "Current version of the frontend."
      }
      control={
        <Button
          size="sm"
          variant="outline"
          disabled={checking || !!run || !!progress}
          onClick={available ? startInstaller : () => void checkFrontendUpdate()}
        >
          {progress ??
            (checking
              ? "Checking…"
              : available
                ? "Update"
                : checked
                  ? "Up to Date"
                  : "Check for Updates")}
        </Button>
      }
    />
  );
}
