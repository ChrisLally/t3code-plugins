import type { FileTree } from "@pierre/trees";

export function revealSourceFolder(model: FileTree, folder: string) {
  model.closeSearch();
  for (const selected of model.getSelectedPaths()) model.getItem(selected)?.deselect();
  if (folder) {
    let ancestor = "";
    for (const segment of folder.split("/")) {
      ancestor += segment + "/";
      const item = model.getItem(ancestor);
      if (item && "expand" in item) item.expand();
    }
    model.getItem(ancestor)?.select();
    model.scrollToPath(ancestor, { focus: true, offset: "top" });
  } else {
    model.focusFirstItem();
    const first = model.getFocusedPath();
    if (first) model.scrollToPath(first, { focus: true, offset: "top" });
  }
}
