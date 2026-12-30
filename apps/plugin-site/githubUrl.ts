// Accept the same public repository and folder links as Desktop, plus direct manifest links.
export function githubUrl(input: string) {
  const match =
    /^https:\/\/github\.com\/([\w-]+\/[\w-][\w.-]*?)(?:\/(tree|blob)\/([\w-][\w.-]*)(?:\/([\w-][\w.-]*(?:\/[\w-][\w.-]*)*))?)?\/?$/i.exec(
      input.trim(),
    );
  if (!match)
    throw Error("Enter a public https://github.com/owner/repo URL or a plugin folder link.");
  const [, project, mode, ref, path = ""] = match;
  const repo = project.replace(/\.git$/, "");
  if (mode === "blob" && !/(^|\/)plugin\.json$/.test(path))
    throw Error("Choose the plugin folder or its plugin.json file.");
  const folder = mode === "blob" ? path.replace(/(^|\/)plugin\.json$/, "") : path;
  const suffix = folder ? "/" + folder : "";
  const url = "https://github.com/" + repo + (ref ? "/tree/" + ref + suffix : "");
  return { repo, ref: ref ?? "HEAD", suffix, url };
}
