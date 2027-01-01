import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { isAbsolutePath } from "@t3tools/shared/path";
import { FolderOpenIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useConnectedEnvironmentIds, useEnvironmentLabel } from "~/state/environments";
import { filesystemEnvironment, useFilesystemReadAccess } from "~/state/filesystem";
import { useEnvironmentQuery } from "~/state/query";
import type { EnvironmentOrigin } from "./installSource";

function EnvironmentOption({ id }: { id: EnvironmentId }) {
  return <option value={id}>{useEnvironmentLabel(id) ?? id}</option>;
}

export function EnvironmentFolder({
  disabled,
  inspect,
  action = "Inspect folder",
  children,
}: {
  children?: (id: EnvironmentId, label: string) => ReactNode;
  disabled: boolean;
  action?: string;
  inspect: (origin: EnvironmentOrigin) => void;
}) {
  const ids = useConnectedEnvironmentIds();
  const [id, setId] = useState<EnvironmentId | null>(null);
  const [input, setInput] = useState("");
  const [browse, setBrowse] = useState("");
  const path = input.trim();
  const target = id && ids.includes(id) ? id : null;
  const label = useEnvironmentLabel(target);
  const access = useFilesystemReadAccess(target);
  const listing = useEnvironmentQuery(
    target && access.canReadFiles && browse
      ? filesystemEnvironment.browse({ environmentId: target, input: { partialPath: browse } })
      : null,
  );
  const valid = isAbsolutePath(path) && !path.split(/[\\/]/).includes("..");
  const directory = listing.data?.parentPath;
  const choose = (folder: string) => {
    setInput(folder);
    setBrowse(folder.replace(/[\\/]$/, "") + "/");
  };
  return (
    <div className="max-w-xl space-y-4">
      <label className="grid gap-2">
        <span className="font-medium">Connected environment</span>
        <select
          className="h-9 rounded-md border bg-background px-2 text-sm"
          value={target ?? ""}
          disabled={!ids.length || disabled}
          onChange={(e) => {
            setId(ids.find((item) => item === e.target.value) ?? null);
            setInput("");
            setBrowse("");
          }}
        >
          <option value="">
            {ids.length ? "Choose an environment" : "No environments connected"}
          </option>
          {ids.map((item) => (
            <EnvironmentOption key={item} id={item} />
          ))}
        </select>
      </label>
      {id && !target && <p role="alert">Reconnect to the selected environment.</p>}
      {target && !access.canReadFiles && !access.isPending && (
        <p role="alert">{access.error ?? "This connection cannot read files."}</p>
      )}
      {target && access.canReadFiles && (
        <>
          <label className="grid gap-2">
            <span className="font-medium">Plugin or catalog folder</span>
            <Input
              value={input}
              placeholder="Paste an absolute path or browse folders"
              onChange={(e) => {
                setInput(e.target.value);
                setBrowse("");
              }}
            />
          </label>
          {path && !valid && <p role="alert">Enter an absolute folder path without .. segments.</p>}
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={disabled || (!!path && !valid)}
              onClick={() => (path ? choose(path) : setBrowse("~"))}
            >
              Browse folders
            </Button>
            <Button
              size="sm"
              disabled={!valid || disabled}
              onClick={() =>
                inspect({
                  kind: "environment",
                  environmentId: target,
                  label: label ?? target,
                  path,
                })
              }
            >
              {action}
            </Button>
          </div>
          {browse &&
            (listing.error ? (
              <p role="alert">{listing.error}</p>
            ) : listing.isPending ? (
              <p>Loading folders…</p>
            ) : (
              directory && (
                <div className="space-y-1 rounded-lg border p-2">
                  <div className="flex items-center gap-2">
                    <span className="flex-1 break-all text-xs">{directory}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setInput("");
                        setBrowse(directory + "/../");
                      }}
                    >
                      Up
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setInput(directory);
                        setBrowse("");
                      }}
                    >
                      Use folder
                    </Button>
                  </div>
                  {listing.data?.entries.map((entry) => (
                    <Button
                      key={entry.fullPath}
                      variant="ghost"
                      size="sm"
                      className="w-full justify-start"
                      onClick={() => choose(entry.fullPath)}
                    >
                      <FolderOpenIcon />
                      {entry.name}
                    </Button>
                  ))}
                </div>
              )
            ))}
          {children?.(target, label ?? target)}
        </>
      )}
    </div>
  );
}
