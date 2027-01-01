#!/usr/bin/env node
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeReadline from "node:readline";
import * as NodeUtil from "node:util";
import { copyPath, selectedFrontend } from "./activation.mjs";
import { frontendPath, install, source, versionKey } from "./installer.mjs";

const { stdin, stdout } = process;
const mb = (bytes) => (bytes / 1_000_000).toFixed(1) + " MB";
const root = NodePath.join(NodeOS.homedir(), ".t3", "frontends", "t3code-plugins");

async function confirm({ current, version, size, rollback, live, signal }) {
  const action = rollback ? "Restore" : current ? "Update" : "Install";
  console.log("  Source     " + (rollback ? "Previous local build" : source));
  console.log("  Frontend   " + (current ? current + " → " : "") + version);
  if (!rollback) console.log("  Download   " + mb(size));
  console.log("  Folder     " + live);
  console.log(
    current
      ? "\n  Save your work. Desktop may reload. The current build will be kept for rollback."
      : "\n  You choose when to activate this frontend in T3 Code Desktop.",
  );
  if (!stdin.isTTY || !stdout.isTTY) throw Error("Run in an interactive terminal to confirm.");
  return ask(action + " frontend?", signal);
}

async function ask(question, signal) {
  const prompt = NodeReadline.createInterface({ input: stdin, output: stdout, signal });
  try {
    prompt.setPrompt("\n  " + question + " (Y/n) ");
    prompt.prompt();
    for await (const line of prompt) {
      const answer = line.trim().toLowerCase();
      if (["", "y", "yes"].includes(answer)) return true;
      if (["n", "no"].includes(answer)) return false;
      prompt.setPrompt("  Please enter yes or no: ");
      prompt.prompt();
    }
    return false;
  } finally {
    prompt.close();
  }
}

let lastMB = -1;
function progress(bytes) {
  const count = Math.floor(bytes / 1_000_000);
  if (count === lastMB) return;
  lastMB = count;
  stdout.write("\r  Downloading " + mb(bytes));
}

const args = process.argv.slice(2);
const background = args.length === 2 && args[0] === "--yes" && args[1] === "--json";

// Only clients that explicitly approve a minimum may advance to a newer release.
const { T3_PLUGINS_FROM: from, T3_PLUGINS_TO: exact, T3_PLUGINS_MINIMUM: minimum } = process.env;
let target = minimum ?? exact;
async function updateSelected() {
  const emit = (phase, percent) =>
    console.log(JSON.stringify({ frontendUpdate: phase, version: target, percent }));
  if (
    !from ||
    !target ||
    (minimum && exact) ||
    versionKey(target) <= versionKey(from) ||
    !(await selectedFrontend(frontendPath(root)))
  ) {
    throw Error("Cannot verify the active managed frontend.");
  }
  emit("checking");
  let total;
  let previous = -1;
  const result = await install(root, {
    confirm: async ({ current, version, size, live }) => {
      if (current !== from || !(await selectedFrontend(live)))
        throw Error("Desktop’s active frontend changed. Check for updates again.");
      if (minimum ? versionKey(version) < versionKey(minimum) : version !== exact)
        throw Error("The approved release is no longer available. Check for updates again.");
      target = version;
      if (minimum) emit("selected");
      total = size;
      return true;
    },
    progress: (bytes) => {
      const percent = Math.min(100, Math.floor((bytes * 100) / total));
      if (previous !== percent) emit("downloading", percent);
      previous = percent;
    },
    phase: emit,
    beforeSwap: async (live, current) => {
      if (current !== from || !(await selectedFrontend(live)))
        throw Error("Desktop’s active frontend changed during the download.");
    },
  });
  if (result.status !== "updated" || result.version !== target)
    throw Error("The installed version changed. Reload the frontend.");
  emit("ready");
}

async function interactive() {
  if (args.length > 1 || (args.length && args[0] !== "--rollback")) {
    throw Error("Usage: t3code-plugins [--rollback]");
  }
  console.log(NodeUtil.styleText("cyan", "\n  ◆ Plugins for T3 Code Desktop\n"));
  const { status, version } = await install(root, {
    rollback: args.length === 1,
    confirm,
    progress,
  });
  if (lastMB >= 0)
    console.log(
      "\r  " + NodeUtil.styleText("green", "✓") + " Downloaded and verified SHA-256 checksum",
    );
  if (status === "cancelled") {
    console.log("  Cancelled.");
  } else {
    const label = {
      installed: "Installed",
      updated: "Updated",
      restored: "Restored",
      current: "Already up to date",
    }[status];
    console.log("  " + NodeUtil.styleText("green", "✓") + " " + label + " · Frontend " + version);
    const directory = frontendPath(root);
    const selected = await selectedFrontend(directory);
    if (selected) {
      console.log("\n  T3 Code Desktop is configured to use this frontend.");
      if (status !== "current") console.log("  If running, Desktop should reload automatically.");
    } else {
      if (selected === undefined)
        console.log("\n  Could not confirm Desktop’s frontend selection.");
      console.log("\n  To activate, open View → Use Custom Frontend… in T3 Code Desktop.");
      console.log("  Paste this path and choose Trust and Use if you trust the build.\n");
      console.log("  " + NodeUtil.styleText("bold", directory));
      if (stdin.isTTY && stdout.isTTY && (await ask("Copy path to clipboard?"))) {
        console.log(
          copyPath(directory)
            ? "  Path copied."
            : "  Clipboard unavailable. Copy the path above manually.",
        );
      }
    }
  }
}

try {
  if (background) await updateSelected();
  else await interactive();
} catch (error) {
  if (background)
    console.error(
      JSON.stringify({
        frontendUpdate: "failed",
        version: target,
        message: error.message,
      }),
    );
  else {
    if (lastMB >= 0) console.log();
    console.error("t3code-plugins:", error.message);
  }
  process.exitCode = 1;
}
