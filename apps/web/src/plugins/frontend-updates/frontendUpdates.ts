import { scheduleUpdateChecks } from "../updateSchedule";
import { versionKey, versionPattern } from "../releaseVersion";
import type { DesktopUpdateState } from "@t3tools/contracts/ipc";
import { create } from "zustand";

export const repo = "ChrisLally/t3code-plugins";
export const repoUrl = "https://github.com/" + repo;
export const releases = repoUrl + "/releases";
const tagPrefix = "frontend-v";
export function frontendReleaseUrl(version: string) {
  return releases + "/tag/" + tagPrefix + encodeURIComponent(version);
}
export function frontendArchiveUrl(version: string) {
  return releases + "/download/" + tagPrefix + encodeURIComponent(version) + "/t3code-plugins.zip";
}
export const updateCommand = "npx t3code-plugins@latest";
export const frontendVersionSearchTitle = "Frontend version";
export const runningVersion: string | undefined = import.meta.env.VITE_PLUGINS_RELEASE;

type Release = {
  tag_name?: string;
  assets?: Array<{ name: string }>;
  draft?: boolean;
  prerelease?: boolean;
  body?: string | null;
  published_at?: string | null;
};

export type FrontendNotes = Pick<DesktopUpdateState, "releaseNotes" | "omittedReleaseCount">;
const emptyNotes: FrontendNotes = { releaseNotes: [], omittedReleaseCount: 0 };

export function frontendNotes(
  current: string,
  target: string,
  latest: Release,
  history: Release[],
): FrontendNotes {
  const versions = new Map([[target, latest]]);
  for (const release of history) {
    if (
      typeof release?.tag_name !== "string" ||
      !release.tag_name.startsWith(tagPrefix) ||
      release.draft ||
      release.prerelease
    )
      continue;
    const version = release.tag_name.slice(tagPrefix.length);
    if (
      !versionPattern.test(version) ||
      versionKey(version) <= versionKey(current) ||
      versionKey(version) >= versionKey(target)
    )
      continue;
    versions.set(version, release);
  }
  const ordered = [...versions].sort(([a], [b]) => versionKey(b).localeCompare(versionKey(a)));
  const releaseNotes = ordered.slice(0, 6).map(([version, release]) => {
    const body = typeof release.body === "string" ? release.body : "";
    const changes = body.split(/^##\s+Full changelog\b/im, 1)[0] ?? "";
    const items = [...changes.matchAll(/^[-*][ \t]+(.+)$/gm)]
      .map((match) => match[1]?.trim() ?? "")
      .filter(Boolean);
    const date = release.published_at;
    return {
      version,
      items: items.slice(0, 8),
      totalItems: items.length,
      ...(date && Number.isFinite(Date.parse(date)) ? { releasedAt: date } : {}),
    };
  });
  return { releaseNotes, omittedReleaseCount: ordered.length - releaseNotes.length };
}

async function readHistory(signal: AbortSignal): Promise<Release[]> {
  const response = await fetch("https://api.github.com/repos/" + repo + "/releases?per_page=10", {
    credentials: "omit",
    signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
  });
  if (!response.ok) throw Error("Release history returned HTTP " + response.status);
  const releases = await response.json();
  if (!Array.isArray(releases)) throw Error("Invalid release history");
  return releases;
}

export function availableRelease(current: string, release: Release) {
  if (!release.tag_name?.startsWith(tagPrefix)) throw Error("Missing release tag.");
  const next = release.tag_name.slice(tagPrefix.length);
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

export async function installation(current: string, signal: AbortSignal) {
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
  notes: FrontendNotes;
  kind: "managed" | "zip" | null;
  available: string | null;
  checking: boolean;
  checked: boolean;
  error: string | null;
};
export const useFrontendUpdate = create<Update>(() => ({
  notes: emptyNotes,
  kind: null,
  available: null,
  checking: false,
  checked: false,
  error: null,
}));

let active: ReturnType<typeof scheduleUpdateChecks> | undefined;

export async function checkFrontendUpdate() {
  await active?.check();
}

async function pollFrontend(owner: AbortSignal, automatic: boolean) {
  if (!runningVersion) return true;
  useFrontendUpdate.setState({ checking: true, error: null });
  let verifiedKind: "managed" | "zip" | null = null;
  try {
    const signal = AbortSignal.any([owner, AbortSignal.timeout(15000)]);
    verifiedKind = await installation(runningVersion, signal);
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
    const latest: Release = await response.json();
    const available = availableRelease(runningVersion, latest);
    let notes = emptyNotes;
    if (available) {
      const history = await readHistory(signal).catch((error) => {
        if (!owner.aborted) console.warn("Could not load earlier frontend releases", error);
        return [];
      });
      notes = frontendNotes(runningVersion, available, latest, history);
    }
    if (!owner.aborted)
      useFrontendUpdate.setState({ kind: verifiedKind, available, notes, checked: true });
  } catch (error) {
    if (owner.aborted) return true;
    const message = error instanceof Error ? error.message : String(error);
    const existing = useFrontendUpdate.getState().available;
    if (verifiedKind && existing) {
      useFrontendUpdate.setState({ kind: verifiedKind, error: automatic ? null : message });
    } else {
      useFrontendUpdate.setState({
        kind: verifiedKind,
        available: null,
        notes: emptyNotes,
        checked: false,
        error: message,
      });
    }
    return false;
  } finally {
    if (!owner.aborted) useFrontendUpdate.setState({ checking: false });
  }
  return true;
}

export function startFrontendChecks() {
  if (import.meta.env.DEV || !runningVersion || !window.desktopBridge) return () => {};
  const schedule = scheduleUpdateChecks(true, pollFrontend);
  active = schedule;
  return () => {
    schedule.stop();
    if (active !== schedule) return;
    active = undefined;
    useFrontendUpdate.setState(useFrontendUpdate.getInitialState());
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

export function meetsFrontendMinimum(version: string | null, minimum: string) {
  return (
    version !== null &&
    versionPattern.test(version) &&
    versionPattern.test(minimum) &&
    versionKey(version) >= versionKey(minimum)
  );
}

// The local connection or offered release can change while the shell starts.
export function installerWrite(
  shell: { supportsConditionalWrites?: boolean | undefined; pid: number | null; status: string },
  home: string | null,
  available: string | null,
  expected: { cwd: string; version: string },
) {
  if (
    !shell.supportsConditionalWrites ||
    !shell.pid ||
    shell.status !== "running" ||
    home !== expected.cwd ||
    !meetsFrontendMinimum(available, expected.version)
  )
    return null;
  return { expectedPid: shell.pid, data: "npx -y t3code-plugins@latest --yes --json\r" };
}

// Shell prompts, npm notices and partial lines can surround the CLI's JSON records.
export function installerEvent(output: string, minimum: string) {
  const lines = output.split("\n");
  for (let i = lines.length - 2; i >= 0; i--) {
    const line = lines[i]!;
    const start = line.indexOf('{"frontendUpdate":');
    if (start < 0) continue;
    let event;
    try {
      event = JSON.parse(line.slice(start));
    } catch {
      continue;
    }
    const version: unknown = event.version;
    if (typeof version !== "string" || !meetsFrontendMinimum(version, minimum)) continue;
    switch (event.frontendUpdate) {
      case "checking":
        return { version, status: "checking" };
      case "selected":
        return { version, status: "Preparing download…" };
      case "downloading":
        if (Number.isInteger(event.percent) && event.percent >= 0 && event.percent <= 100)
          return { version, status: `Downloading ${event.percent}%` };
        break;
      case "verifying":
        return { version, status: "Verifying…" };
      case "installing":
        return { version, status: "Installing…" };
      case "ready":
        return { version, status: "ready" };
      case "failed":
        return {
          version,
          status: "failed",
          message: typeof event.message === "string" ? event.message : undefined,
        };
    }
  }
  return null;
}
