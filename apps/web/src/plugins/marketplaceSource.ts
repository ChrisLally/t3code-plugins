// Shared by the app and the release scripts, so both accept exactly the same catalog entries.
export const validPath = /^[\w-][\w.-]*(\/[\w-][\w.-]*)*$/;
/** SHA-1 or SHA-256. Our own catalog uses SHA-256. */
export const commitPattern = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;

/**
 * Reads where a marketplace.json entry points. A released plugin names its commit in the format
 * Claude Code marketplaces use. Any other object is an error, never an unreleased plugin.
 */
export function parseMarketplaceSource(value: unknown) {
  if (typeof value === "string") {
    const path = value.replace(/^\.\//, "");
    return validPath.test(path) ? { path } : undefined;
  }
  if (!value || typeof value !== "object") return;
  const { source, url, path, sha } = value as Record<string, unknown>;
  const repo =
    typeof url === "string" &&
    /^https:\/\/github\.com\/([\w-]+\/[\w.-]+?)(?:\.git)?$/.exec(url)?.[1];
  if (
    source !== "git-subdir" ||
    !repo ||
    typeof path !== "string" ||
    !validPath.test(path) ||
    typeof sha !== "string" ||
    !commitPattern.test(sha)
  )
    return;
  return { path, release: { repo, sha } };
}
