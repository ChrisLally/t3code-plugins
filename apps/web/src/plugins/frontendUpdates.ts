import { create } from "zustand";

const repo = "ChrisLally/t3code-plugins";
export const releases = "https://github.com/" + repo + "/releases";
export const frontendNotice = {
  title: "Plugins frontend update",
  action: "View update",
  available: (version: string) => `Plugins frontend ${version} is available.`,
};
export const updateCommand = "npx t3code-plugins@latest";
export const runningVersion: string | undefined = import.meta.env.VITE_PLUGINS_RELEASE;

function versionKey(version: string) {
  const parts = /^0\.0\.0-(\d{8})\.(\d{1,15})$/.exec(version);
  if (!parts?.[1] || !parts[2]) throw Error("Unrecognized frontend version.");
  return parts[1] + parts[2].padStart(15, "0");
}

export function availableRelease(
  current: string,
  release: {
    tag_name?: string;
    assets?: Array<{ name: string }>;
  },
) {
  if (!release.tag_name?.startsWith("v")) throw Error("Missing release tag.");
  const next = release.tag_name.slice(1);
  if (
    !["t3code-plugins.zip", "t3code-plugins.zip.sha256"].every((name) =>
      release.assets?.some((asset) => asset.name === name),
    )
  ) {
    throw Error("The release archive or checksum is missing.");
  }
  return versionKey(next) > versionKey(current) ? next : null;
}

export function installationKind(current: string, fileVersion: string, marker: unknown) {
  versionKey(current);
  if (fileVersion.trim() !== current)
    throw Error("Frontend files changed. Reload before updating.");
  if (marker === undefined) return "zip";
  if (
    marker &&
    typeof marker === "object" &&
    "installer" in marker &&
    marker.installer === "t3code-plugins" &&
    "version" in marker &&
    marker.version === current
  )
    return "managed";
  throw Error("Could not verify the frontend installer marker.");
}

async function installation(current: string, signal: AbortSignal) {
  const options = { cache: "no-store", signal } as const;
  const [version, marker] = await Promise.all([
    fetch("/VERSION.txt", options),
    fetch("/t3code-plugins-cli.json", options),
  ]);
  if (!version.ok || (!marker.ok && marker.status !== 404))
    throw Error("Cannot read frontend installation details.");
  return installationKind(
    current,
    await version.text(),
    marker.ok ? await marker.json() : undefined,
  );
}

type Update = {
  kind: "managed" | "zip" | null;
  available: string | null;
  checking: boolean;
  checked: boolean;
  error: string | null;
};
export const useFrontendUpdate = create<Update>(() => ({
  kind: null,
  available: null,
  checking: false,
  checked: false,
  error: null,
}));

const hour = 3600000;
let lastAttempt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let active: AbortController | undefined;

export async function checkFrontendUpdate(automatic = false) {
  if (!active || !runningVersion || useFrontendUpdate.getState().checking) return;
  clearTimeout(timer);
  lastAttempt = Date.now();
  useFrontendUpdate.setState({ checking: true, error: null });
  const owner = active;
  let retry = false;
  try {
    const signal = AbortSignal.any([owner.signal, AbortSignal.timeout(15000)]);
    const kind = await installation(runningVersion, signal);
    const response = await fetch("https://api.github.com/repos/" + repo + "/releases/latest", {
      cache: "no-store",
      credentials: "omit",
      signal,
    });
    if (!response.ok)
      throw Error(
        response.status === 429 || response.status === 403
          ? "GitHub limited the request. Try again later."
          : "GitHub returned HTTP " + response.status + ".",
      );
    const available = availableRelease(runningVersion, await response.json());
    if (active === owner) useFrontendUpdate.setState({ kind, available, checked: true });
  } catch (error) {
    if (active !== owner) return;
    useFrontendUpdate.setState({
      available: null,
      checked: false,
      error: error instanceof Error ? error.message : String(error),
    });
    retry = automatic;
  } finally {
    if (active === owner) {
      useFrontendUpdate.setState({ checking: false });
      timer = setTimeout(() => void checkFrontendUpdate(!retry), retry ? 120000 : hour);
    }
  }
}

export function startFrontendChecks() {
  if (import.meta.env.DEV || !runningVersion || !window.desktopBridge) return () => {};
  active = new AbortController();
  const resume = () => {
    if (Date.now() - lastAttempt < hour || useFrontendUpdate.getState().checking) return;
    clearTimeout(timer);
    timer = setTimeout(() => void checkFrontendUpdate(true), 15000);
  };
  timer = setTimeout(() => void checkFrontendUpdate(true), 15000);
  window.addEventListener("focus", resume);
  return () => {
    active?.abort();
    active = undefined;
    lastAttempt = 0;
    useFrontendUpdate.setState(useFrontendUpdate.getInitialState());
    clearTimeout(timer);
    window.removeEventListener("focus", resume);
  };
}

export function nativeTerminalAllowed(input: {
  primary: string | null;
  host: string | null;
  clientOS: string;
  serverOS: string;
  wsl: boolean;
  permitted: boolean;
}) {
  return Boolean(
    input.primary &&
    input.primary === input.host &&
    input.permitted &&
    !input.wsl &&
    input.clientOS === input.serverOS &&
    ["darwin", "linux", "win32"].includes(input.clientOS),
  );
}
