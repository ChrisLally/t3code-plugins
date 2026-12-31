import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";
import * as NodeStreamPromises from "node:stream/promises";
import lockfile from "proper-lockfile";
import yauzl from "yauzl";

const repo = "ChrisLally/t3code-plugins";
export const source = "https://github.com/" + repo;
const archive = "t3code-plugins.zip";
const marker = "t3code-plugins-cli.json";
const MiB = 1024 * 1024;

export function versionKey(version) {
  const match = /^0\.0\.0-(\d{8})\.(\d{1,15})$/.exec(version);
  if (!match) throw Error("Unsupported frontend version: " + version);
  return match[1] + match[2].padStart(15, "0");
}

async function response(url, signal) {
  const res = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(180000)]) });
  if (!res.ok) throw Error("GitHub returned HTTP " + res.status + " for " + url);
  return res;
}

async function latest(signal) {
  const res = await response("https://api.github.com/repos/" + repo + "/releases/latest", signal);
  const { tag_name, assets } = await res.json();
  // During the cutover the CLI ships before the first frontend-v release.
  const match = typeof tag_name === "string" && /^(?:frontend-)?v(.+)$/.exec(tag_name);
  if (!match) throw Error("Missing release version");
  const size = assets?.find((asset) => asset.name === archive)?.size;
  if (!Number.isSafeInteger(size) || size <= 0 || size > 256 * MiB)
    throw Error("Missing or invalid release ZIP size");
  return { version: match[1], tag: tag_name, size };
}

async function download(tag, path, signal, progress, phase) {
  const url = source + "/releases/download/" + tag + "/" + archive;
  const checksum = (await (await response(url + ".sha256", signal)).text()).trim();
  if (!/^[a-f0-9]{64}  t3code-plugins\.zip$/.test(checksum))
    throw Error("Invalid release checksum");
  const hash = NodeCrypto.createHash("sha256");
  let bytes = 0;
  const res = await response(url, signal);
  await NodeStreamPromises.pipeline(
    res.body,
    async function* (chunks) {
      for await (const chunk of chunks) {
        bytes += chunk.length;
        if (bytes > 256 * MiB) throw Error("Release download too large");
        progress?.(bytes);
        hash.update(chunk);
        yield chunk;
      }
    },
    NodeFS.createWriteStream(path, { flags: "wx" }),
  );
  phase?.("verifying");
  if (hash.digest("hex") !== checksum.slice(0, 64)) throw Error("Release checksum mismatch");
}

function safePath(path) {
  if (
    path
      .split("/")
      .some(
        (part) =>
          !part ||
          part === "." ||
          part === ".." ||
          /[\\:*?"<>|\x00-\x1f]|[. ]$/.test(part) ||
          /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part),
      )
  ) {
    throw Error("Unsafe release path: " + path);
  }
  return path;
}

async function extract(path, dest, signal) {
  const zip = await yauzl.openPromise(path, { strictFileNames: true });
  let size = 0;
  try {
    if (zip.entryCount > 20000) throw Error("Too many ZIP entries");
    for await (const entry of zip.eachEntry()) {
      signal.throwIfAborted();
      const name = entry.fileName;
      const directory = name.endsWith("/");
      const kind = (entry.externalFileAttributes >>> 16) & 0xf000;
      if (!name.startsWith("t3code-plugins/") || (kind && kind !== (directory ? 0x4000 : 0x8000))) {
        throw Error("Unexpected ZIP entry: " + name);
      }
      if (name === "t3code-plugins/") continue;
      const relative = safePath(name.slice("t3code-plugins/".length).replace(/\/$/, ""));
      if (directory) continue;
      size += entry.uncompressedSize;
      if (size > 512 * MiB) throw Error("Extracted release too large");
      const target = NodePath.join(dest, relative);
      await NodeFSP.mkdir(NodePath.dirname(target), { recursive: true });
      await NodeStreamPromises.pipeline(
        await zip.openReadStreamPromise(entry),
        NodeFS.createWriteStream(target, { flags: "wx" }),
      );
    }
  } finally {
    zip.close();
  }
}

async function validate(dir, version) {
  const read = (path) => NodeFSP.readFile(NodePath.join(dir, path), "utf8");
  if ((await read("VERSION.txt")).trim() !== version) throw Error("Release version mismatch");
  const registry = JSON.parse(await read("plugins/registry.json"));
  if (
    registry.installation !== "42d30981c4e34beb9a059d59c145a073" ||
    !Array.isArray(registry.entries) ||
    registry.entries.length ||
    registry.root
  )
    throw Error("Invalid release registry");
  if (!JSON.parse(await read("third-party-licenses.json")).entries?.length)
    throw Error("Missing licenses");
  const scripts = [...(await read("index.html")).matchAll(/<script\b[^>]*\bsrc="\/([^"]+)"/g)];
  if (!scripts.length) throw Error("Missing frontend entry script");
  for (const [, file] of scripts) {
    const stat = await NodeFSP.lstat(NodePath.join(dir, safePath(file)));
    if (!stat.isFile() || !stat.size) throw Error("Invalid entry script");
  }
}

async function directory(path) {
  const stat = await NodeFSP.lstat(path).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
  if (stat && !stat.isDirectory()) throw Error("Expected a real directory at " + path);
  return Boolean(stat);
}

async function managed(dir) {
  if (!(await directory(dir))) return null;
  try {
    const file = NodePath.join(dir, marker);
    if (!(await NodeFSP.lstat(file)).isFile()) throw Error("Invalid installation marker");
    const { version, installer } = JSON.parse(await NodeFSP.readFile(file, "utf8"));
    if (installer !== "t3code-plugins") throw Error("Unknown installer");
    versionKey(version);
    return version;
  } catch (error) {
    throw Error("Refusing to replace unmanaged folder " + dir + ": " + error.message, {
      cause: error,
    });
  }
}

// During a swap, parked holds the outgoing frontend until the replacement is live.
async function recover(live, previous, parked, signal) {
  const current = await managed(live);
  const backup = await managed(previous);
  const outgoing = await managed(parked);
  signal.throwIfAborted();
  if (outgoing) {
    if (!current) await NodeFSP.rename(parked, live);
    else {
      if (backup) await NodeFSP.rm(previous, { recursive: true });
      signal.throwIfAborted();
      await NodeFSP.rename(parked, previous);
    }
  } else if (!current && backup) await NodeFSP.rename(previous, live);
}

export function frontendPath(root) {
  return NodePath.join(root, "current");
}

export async function install(
  root,
  {
    confirm,
    progress,
    phase,
    beforeSwap,
    rollback = false,
    getLatest = latest,
    getArchive = download,
  } = {},
) {
  await NodeFSP.mkdir(root, { recursive: true, mode: 0o700 });
  await directory(root);
  const controller = new AbortController();
  const { signal } = controller;
  const release = await lockfile
    .lock(root, {
      lockfilePath: NodePath.join(root, "install.lock"),
      stale: 30_000,
      update: 10_000,
      onCompromised: (cause) =>
        controller.abort(Error("Installer lost its lock. Retry the update.", { cause })),
    })
    .catch((error) => {
      if (error.code !== "ELOCKED") throw error;
      throw Error("Installer locked. If the previous installer stopped, retry in 30 seconds.", {
        cause: error,
      });
    });
  const live = frontendPath(root);
  const previous = NodePath.join(root, "previous");
  const parked = NodePath.join(root, "outgoing");
  let temp;
  try {
    await recover(live, previous, parked, signal);
    const current = await managed(live);
    let next = previous;
    let version;
    let size;
    let tag;
    if (rollback) {
      version = await managed(previous);
      if (!version) throw Error("No previous frontend to restore");
    } else {
      ({ version, size, tag } = await getLatest(signal));
      signal.throwIfAborted();
      const key = versionKey(version);
      if (current && key <= versionKey(current)) {
        await validate(live, current);
        return { status: "current", version: current };
      }
    }
    const approved = await confirm({ current, version, size, rollback, live, signal });
    signal.throwIfAborted();
    if (!approved) return { status: "cancelled" };
    if (!rollback) {
      temp = await NodeFSP.mkdtemp(NodePath.join(root, "stage-"));
      next = NodePath.join(temp, "build");
      const zip = NodePath.join(temp, archive);
      await getArchive(tag, zip, signal, progress, phase);
      phase?.("installing");
      signal.throwIfAborted();
      await extract(zip, next, signal);
      await NodeFSP.writeFile(
        NodePath.join(next, marker),
        JSON.stringify({ installer: "t3code-plugins", version }),
        { flag: "wx" },
      );
    }
    await validate(next, version);
    if (beforeSwap) await beforeSwap(live, await managed(live));
    signal.throwIfAborted();
    if (current) await NodeFSP.rename(live, parked);
    try {
      signal.throwIfAborted();
      await NodeFSP.rename(next, live);
    } finally {
      await recover(live, previous, parked, signal);
    }
    return { status: rollback ? "restored" : current ? "updated" : "installed", version };
  } finally {
    try {
      if (temp) await NodeFSP.rm(temp, { recursive: true, force: true });
    } finally {
      signal.throwIfAborted();
      await release();
    }
  }
}
