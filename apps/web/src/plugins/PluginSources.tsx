import { githubSource, discoverCatalog } from "./installSource";
import { useEffect, useRef, useState } from "react";
import { Switch } from "~/components/ui/switch";
import {
  Table,
  TableBody,
  TableRow,
  TableCell,
  TableHeader,
  TableHead,
} from "~/components/ui/table";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { SettingsRow, SettingsSection } from "~/components/settings/settingsLayout";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { useEnvironmentConnected } from "~/state/environments";
import { EnvironmentFolder } from "./EnvironmentFolder";
import {
  address,
  changeLibraries,
  libraryId,
  loadLibrary,
  defaultLibrary,
  resetLibraries,
  type Library,
  type LibraryAction,
} from "./savedSources";

function SourceRow({
  library,
  change,
}: {
  library: Library;
  change: (action: LibraryAction) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const remote = library.origin.kind === "environment" ? library.origin : null;
  const connected = useEnvironmentConnected(remote?.environmentId ?? null);
  const builtIn = libraryId(library) === libraryId(defaultLibrary);
  return (
    <TableRow>
      <TableCell className="whitespace-normal wrap-anywhere">
        <div className="font-medium">{library.name}</div>
        {remote && !connected && <span className="text-muted-foreground">Offline</span>}
        <div className="text-muted-foreground sm:hidden">{address(library)}</div>
      </TableCell>
      {confirm ? (
        <TableCell colSpan={3} className="whitespace-normal">
          Remove this catalog? Installed plugins and their update paths will stay on this device.
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button size="sm" variant="destructive-outline" onClick={() => change("remove")}>
              Remove catalog
            </Button>
          </div>
        </TableCell>
      ) : (
        <>
          <TableCell className="hidden whitespace-normal wrap-anywhere sm:table-cell">
            <span className="text-muted-foreground">{address(library)}</span>
          </TableCell>
          <TableCell className="text-center">
            <Switch
              size="sm"
              aria-label={`Show ${library.name} in Browse`}
              checked={!library.hidden}
              onCheckedChange={(shown) => change(shown ? "show" : "hide")}
            />
          </TableCell>
          <TableCell>
            {!builtIn && (
              <Button
                size="icon-sm"
                variant="ghost-destructive"
                aria-label={`Remove ${library.name}`}
                onClick={() => setConfirm(true)}
              >
                <Trash2Icon />
              </Button>
            )}
          </TableCell>
        </>
      )}
    </TableRow>
  );
}

export function PluginSources({
  installation,
  libraries,
  readError,
  onChange,
}: {
  installation: string;
  libraries: Library[];
  readError: string;
  onChange: (items: Library[]) => void;
}) {
  const [error, setError] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [mode, setMode] = useState<"GitHub" | "Environment" | null>(null);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- cancel the pending catalog check when the dialog closes
  useEffect(() => () => request.current?.abort(), []);
  function reset() {
    request.current?.abort();
    setError("");
    setMode(null);
    setName("");
    setUrl("");
    setBusy(false);
  }
  async function save(input: Library | string, action: LibraryAction = "add") {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      let library: Library;
      if (typeof input === "string") {
        const source = await githubSource(input, controller.signal);
        await discoverCatalog(source);
        controller.signal.throwIfAborted();
        library = { name: name.trim(), origin: source.origin };
      } else {
        library = input;
        if (action === "add") {
          if (!library.name) throw Error("Enter a catalog name.");
          await loadLibrary(library, controller.signal);
          controller.signal.throwIfAborted();
        }
      }
      onChange(changeLibraries(installation, library, action));
      reset();
    } catch (error) {
      if (!controller.signal.aborted) {
        setError(String(error));
        setBusy(false);
      }
    }
  }
  return (
    <SettingsSection
      title={mode ? "Add catalog" : "Catalogs"}
      headerAction={
        readError ? null : mode ? (
          <Button size="sm" variant="outline" onClick={reset}>
            Cancel
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setMode("Environment")}>
            <PlusIcon />
            Add catalog
          </Button>
        )
      }
    >
      {(error || readError) && (
        <p role="alert" className="p-4 text-sm text-destructive">
          {error || readError}
        </p>
      )}
      {readError && (
        <SettingsRow
          title="Could not read plugin catalogs"
          description="Reset removes all saved catalogs and restores the community catalog. Installed plugins and their update paths stay intact."
          control={
            <div className="flex gap-2">
              {confirmReset && (
                <Button size="sm" variant="ghost" onClick={() => setConfirmReset(false)}>
                  Cancel
                </Button>
              )}
              <Button
                size="sm"
                variant="destructive-outline"
                onClick={() => {
                  if (!confirmReset) {
                    setConfirmReset(true);
                    return;
                  }
                  try {
                    onChange(resetLibraries(installation));
                    setError("");
                    setConfirmReset(false);
                  } catch (error) {
                    setError(String(error));
                  }
                }}
              >
                {confirmReset ? "Confirm reset" : "Reset catalogs…"}
              </Button>
            </div>
          }
        />
      )}
      {mode && (
        <div className="space-y-3 p-4 text-sm">
          <div className="flex gap-2">
            {(["Environment", "GitHub"] as const).map((value) => (
              <Button
                key={value}
                size="sm"
                disabled={busy}
                variant={mode === value ? "default" : "outline"}
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
              >
                {value}
              </Button>
            ))}
          </div>
          <label className="grid max-w-xl gap-2">
            Catalog name
            <Input
              disabled={busy}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Personal plugins"
            />
          </label>
          {mode === "Environment" ? (
            <>
              <p className="text-muted-foreground">
                Select a folder containing plugin folders or a marketplace.json file.
              </p>
              <EnvironmentFolder
                action={busy ? "Checking…" : "Add catalog"}
                disabled={busy}
                inspect={(origin) => void save({ name: name.trim(), origin })}
              />
            </>
          ) : (
            <>
              <label className="grid max-w-xl gap-2">
                Public GitHub repository or folder with marketplace.json
                <Input
                  value={url}
                  disabled={busy}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://github.com/owner/repository"
                />
              </label>
              <Button
                size="sm"
                disabled={busy || !name.trim() || !url.trim()}
                onClick={() => void save(url)}
              >
                {busy ? "Checking…" : "Add catalog"}
              </Button>
            </>
          )}
        </div>
      )}
      {!readError && !mode && (
        <Table layout="fixed" aria-label="Plugin catalogs">
          <TableHeader>
            <TableRow>
              <TableHead className="sm:w-[30%]">Catalog</TableHead>
              <TableHead className="hidden sm:table-cell">URL or folder</TableHead>
              <TableHead className="w-20 text-center">Visible</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Remove</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {libraries.map((library) => (
              <SourceRow
                key={libraryId(library)}
                library={library}
                change={(action) => void save(library, action)}
              />
            ))}
          </TableBody>
        </Table>
      )}
    </SettingsSection>
  );
}
