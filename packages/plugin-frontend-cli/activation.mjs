import * as NodeChildProcess from "node:child_process";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

export async function selectedFrontend(directory, home = NodeOS.homedir(), env = process.env) {
  const configured = env.T3CODE_HOME?.trim();
  let base = NodePath.join(home, ".t3");
  if (configured) {
    if (configured === "~") base = home;
    else if (/^~[\\/]/.test(configured)) base = NodePath.join(home, configured.slice(2));
    else if (NodePath.isAbsolute(configured)) base = configured;
    else return undefined; // Desktop may have a different working directory.
  }
  const state = !configured && env.VITE_DEV_SERVER_URL?.trim() ? "dev" : "userdata";
  const file = NodePath.join(base, state, "desktop-settings.json");
  try {
    const settings = JSON.parse(await NodeFSP.readFile(file, "utf8"));
    // Desktop compares the saved string with the real path it approved at selection time.
    return settings.customFrontend?.directory === (await NodeFSP.realpath(directory));
  } catch (error) {
    if (error.code === "ENOENT") return false;
    return undefined;
  }
}

export function copyPath(
  directory,
  // oxlint-disable-next-line t3code/no-global-process-runtime -- Standalone npm CLI with no T3 runtime. Tests inject the target platform.
  platform = process.platform,
  env = process.env,
  run = NodeChildProcess.spawnSync,
) {
  let command;
  let args = [];
  if (platform === "darwin") command = "/usr/bin/pbcopy";
  else if (platform === "win32" && env.SystemRoot) {
    command = NodePath.win32.join(env.SystemRoot, "System32", "clip.exe");
  } else if (platform === "linux" && env.WAYLAND_DISPLAY) command = "wl-copy";
  else if (platform === "linux" && env.DISPLAY) {
    command = "xclip";
    args = ["-selection", "clipboard"];
  } else return false;

  // Clipboard owners on Linux can keep inherited output pipes open after the command exits.
  const result = run(command, args, {
    input: Buffer.from(directory, platform === "win32" ? "utf16le" : "utf8"),
    stdio: ["pipe", "ignore", "ignore"],
    timeout: 5000,
    windowsHide: true,
  });
  return !result.error && result.status === 0;
}
