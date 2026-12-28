import { useEffect, useRef, useState } from "react";
import { PlusIcon } from "lucide-react";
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
  readLibraries,
  resetLibraries,
  type Library,
} from "./savedSources";

function SourceRow({ library, remove }: { library: Library; remove: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const remote = library.origin.kind === "environment" ? library.origin : null;
  const connected = useEnvironmentConnected(remote?.environmentId ?? null);
  return (
    <SettingsRow
      title={library.name}
      description={
        confirm
          ? "Remove this source from Browse? Installed plugins and their update paths will stay on this device."
          : address(library)
      }
      status={remote && !connected ? "Offline" : undefined}
      control={
        <div className="flex gap-2">
          {confirm && (
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
          )}
          <Button
            size="sm"
            variant={confirm ? "destructive-outline" : "outline"}
            onClick={() => (confirm ? remove() : setConfirm(true))}
          >
            {confirm ? "Remove source" : "Remove…"}
          </Button>
        </div>
      }
    />
  );
}

export function PluginSources({ installation }: { installation: string }) {
  const [state, setState] = useState(() => {
    try {
      return { libraries: readLibraries(installation), error: "", invalid: false };
    } catch (error) {
      return { libraries: [] as Library[], error: String(error), invalid: true };
    }
  });
  const [confirmReset, setConfirmReset] = useState(false);
  const [mode, setMode] = useState<"GitHub" | "Environment" | null>(null);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- cancel the pending source check on leaving Settings
  useEffect(() => () => request.current?.abort(), []);
  function reset() {
    request.current?.abort();
    setMode(null);
    setName("");
    setUrl("");
    setBusy(false);
  }
  async function save(library: Library, remove = false) {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      if (!remove) {
        if (!library.name) throw Error("Enter a source name.");
        await loadLibrary(library, controller.signal);
        controller.signal.throwIfAborted();
      }
      setState({
        libraries: changeLibraries(installation, library, remove),
        error: "",
        invalid: false,
      });
      reset();
    } catch (error) {
      if (!controller.signal.aborted) {
        setState({ ...state, error: String(error) });
        setBusy(false);
      }
    }
  }
  return (
    <SettingsSection
      id="plugin-sources"
      title="Plugin sources"
      headerAction={
        state.invalid ? null : mode ? (
          <Button size="sm" variant="outline" onClick={reset}>
            Cancel
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setMode("Environment")}>
            <PlusIcon />
            Add source
          </Button>
        )
      }
    >
      {state.error && (
        <p role="alert" className="p-4 text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.invalid && (
        <SettingsRow
          title="Could not read plugin sources"
          description="Reset removes all saved sources and restores the community catalog. Installed plugins and their update paths stay intact."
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
                    setState({
                      libraries: resetLibraries(installation),
                      error: "",
                      invalid: false,
                    });
                    setConfirmReset(false);
                  } catch (error) {
                    setState({ ...state, error: String(error) });
                  }
                }}
              >
                {confirmReset ? "Confirm reset" : "Reset sources…"}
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
            Source name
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
                action={busy ? "Checking…" : "Add source"}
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
                onClick={() =>
                  void save({
                    name: name.trim(),
                    origin: { kind: "github", url: url.trim().replace(/\/$/, "") },
                  })
                }
              >
                {busy ? "Checking…" : "Add source"}
              </Button>
            </>
          )}
        </div>
      )}
      {!state.invalid && !mode && !state.libraries.length && (
        <SettingsRow title="No saved sources" />
      )}
      {!mode &&
        state.libraries.map((library) => (
          <SourceRow
            key={libraryId(library)}
            library={library}
            remove={() => void save(library, true)}
          />
        ))}
    </SettingsSection>
  );
}
