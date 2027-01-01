import { jsEntry, htmlEntry } from "../catalog";
import { parseDiffFromFile } from "@pierre/diffs";
import { presentationChanged, type Prepared, type Snapshot } from "../installation/installSource";
export function prepareDiff(current: Snapshot, next: Prepared, currentFormat?: "html") {
  const entryPath = next.item.format === "html" || currentFormat === "html" ? htmlEntry : jsEntry;

  const pairs: readonly {
    readonly path: string;
    readonly oldText: string;
    readonly newText: string;
  }[] = [
    { path: entryPath, oldText: current.code, newText: next.snapshot.code },
    { path: "plugin.json", oldText: current.manifest, newText: next.snapshot.manifest },
    ...(current.readme !== undefined || next.snapshot.readme !== undefined
      ? [
          {
            path: "README.md",
            oldText: current.readme ?? "",
            newText: next.snapshot.readme ?? "",
          },
        ]
      : []),
  ];

  const changed = pairs
    .filter((pair) => pair.oldText !== pair.newText)
    .map((pair) => ({
      type: "diff" as const,
      id: pair.path,
      fileDiff: parseDiffFromFile(
        { name: pair.path, contents: pair.oldText },
        { name: pair.path, contents: pair.newText },
      ),
      version: 1,
      collapsed: false,
    }));

  const imagesChanged = presentationChanged(current, next.snapshot);

  return { changed, imagesChanged };
}
