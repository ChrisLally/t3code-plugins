import { useAtomValue } from "@effect/atom-react";
import { localEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { Switch } from "~/components/ui/switch";
import { useState } from "react";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import {
  environmentDirectory,
  prepareSnapshot,
  type Prepared,
} from "../installation/installSource";
import { startManagerDevelopment } from "./managerDevelopment";
import { managerId } from "./managerIdentity";
import { clearPluginUpdate, usePluginUpdatesOff } from "../automaticUpdates";
import {
  setIncludeInUpdates,
  pluginManagement as requests,
  pluginSnapshot,
  type Row,
} from "../registry";
export {
  pluginIconUrl,
  pluginCompatibilityError,
  runningPlugin,
  usePlugins,
  usePluginState,
} from "../registry";

// Only host controls can request a new approval. This is an API boundary,
// not isolation from arbitrary JavaScript running on the same page.
export const pluginManagement = {
  inspect: requests.inspect,
  installedCopy: requests.installedCopy,
  originalCopy: requests.originalCopy,
  read: requests.read,
  proposeEdit: requests.proposeEdit,

  refresh: requests.refresh,
  async remove(id: string, current: Row | undefined) {
    if (pluginSnapshot().rows.find((row) => row.id === id) !== current)
      throw Error("Plugin changed. Review removal again.");
    await requests.remove(id);
    clearPluginUpdate(id);
  },
  toggle(row: Row) {
    if (!row.enabled) throw Error("Review this plugin before enabling it.");
    return requests.toggle(row);
  },
};
export type Run = (action: () => Promise<void>) => Promise<void>;
export function ApproveEnable({ row, disabled, run }: { row: Row; disabled: boolean; run: Run }) {
  return (
    <Button
      size="sm"
      disabled={disabled || !!row.enabled}
      onClick={() => void run(() => requests.toggle(row))}
    >
      Trust and enable
    </Button>
  );
}

export function ApproveInstall({
  prepared,
  current,
  disabled,
  run,
  label,
  baseRevision,
}: {
  prepared: Prepared;
  current: Row | undefined;
  disabled: boolean;
  run: Run;
  label: string;
  baseRevision?: string;
}) {
  const [approval, setApproval] = useState<string>();
  const { item, snapshot } = prepared;
  const target = pluginSnapshot().catalog?.installation;
  const approvalKey = ({ item, snapshot }: Prepared) =>
    JSON.stringify([
      target,
      item.id,
      item.revision,
      snapshot.source,
      snapshot.origin,
      current?.revision,
      current?.source,
      baseRevision,
    ]);
  const key = approvalKey(prepared);
  const commit = async () => {
    const checked = await prepareSnapshot(snapshot);
    const state = pluginSnapshot();
    if (
      !target ||
      state.catalog?.installation !== target ||
      state.rows.find((row) => row.id === item.id) !== current ||
      (baseRevision !== undefined && current?.revision !== baseRevision) ||
      approval !== key ||
      approvalKey(checked) !== key
    )
      throw Error("Plugin or destination changed. Review the package again.");
    await requests.install(checked, baseRevision);
    clearPluginUpdate(checked.item.id);
  };
  return (
    <>
      <label className="flex basis-full cursor-pointer items-start gap-2.5 text-xs">
        <Checkbox
          checked={approval === key}
          disabled={disabled}
          onCheckedChange={(value) => setApproval(value ? key : undefined)}
        />
        <span className="leading-snug wrap-anywhere">
          I reviewed and trust {item.id} from {snapshot.source}.
          {current?.development && " This updates the development copy."}
          {!baseRevision && " It will be enabled immediately."}
        </span>
      </label>
      <Button size="sm" disabled={disabled || approval !== key} onClick={() => void run(commit)}>
        {label}
      </Button>
    </>
  );
}

export function IncludeInUpdates({
  row,
  disabled,
  run,
}: {
  row: Row;
  disabled: boolean;
  run: Run;
}) {
  const off = usePluginUpdatesOff();
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border p-4">
      <div className="space-y-1">
        <h3 className="font-medium">Include in Update everything</h3>
        <p className="text-xs text-muted-foreground">
          When you confirm, install changes from this source without reviewing each diff. Changes to
          ownership or declared access still require review.
          {!row.format && " JavaScript runs with full frontend access."}
        </p>
      </div>
      <Switch
        aria-label="Include in Update everything"
        checked={!!row.includeInUpdates}
        disabled={disabled || off || !!row.pending}
        onCheckedChange={(enabled) => void run(() => setIncludeInUpdates(row, enabled))}
      />
    </div>
  );
}

/** Host-owned trust step for a development folder. Handles ordinary plugins and Plugin Manager. */
export function ApproveDevelopment({
  prepared,
  disabled,
  run,
}: {
  prepared: Prepared;
  disabled: boolean;
  run: Run;
}) {
  const [approval, setApproval] = useState<string>();
  const { item, snapshot } = prepared;
  const { origin } = snapshot;
  const approvalKey = ({ item, snapshot }: Prepared) => {
    const { catalog, rows } = pluginSnapshot();
    const current = rows.find((row) => row.id === item.id);
    return JSON.stringify([
      catalog?.installation,
      item.id,
      item.revision,
      snapshot.source,
      snapshot.origin,
      current?.revision,
      current?.source,
      current?.development,
    ]);
  };
  const key = approvalKey(prepared);
  if (origin?.kind !== "environment")
    return (
      <p role="alert" className="text-sm text-destructive">
        Choose a folder in an environment to use development mode.
      </p>
    );
  const start = async () => {
    const checked = await prepareSnapshot(snapshot);
    const { catalog, rows } = pluginSnapshot();
    if (!catalog || approval !== key || approvalKey(checked) !== key)
      throw Error("Plugin or folder changed. Review the folder again.");
    if (item.id === managerId) {
      await startManagerDevelopment(catalog.installation, checked);
      return;
    }
    const row = rows.find((row) => row.id === item.id);
    if (!row) throw Error("Install this plugin before using development mode.");
    await requests.startDevelopment(checked, row);
    if (pluginSnapshot().rows.some((row) => row.id === item.id && row.pending))
      window.location.reload();
  };
  return (
    <>
      <label className="flex basis-full cursor-pointer items-start gap-2.5 text-xs">
        <Checkbox
          checked={approval === key}
          disabled={disabled}
          onCheckedChange={(value) => setApproval(value ? key : undefined)}
        />
        <span className="leading-snug wrap-anywhere">
          I trust {item.id} from {environmentDirectory(origin)} on {origin.label}. Anyone who can
          write to this folder, including agents, can change what runs here.{" "}
          {item.format === "html"
            ? "HTML changes apply automatically."
            : "JavaScript has full frontend access, and each change waits for your approval."}
        </span>
      </label>
      <Button size="sm" disabled={disabled || approval !== key} onClick={() => void run(start)}>
        Trust and start
      </Button>
    </>
  );
}

export type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
export { isAbsolutePath, workspaceRelativeFilePath } from "@t3tools/shared/path";
export function useLocalEnvironmentId() {
  return useAtomValue(localEnvironmentIdAtom);
}
