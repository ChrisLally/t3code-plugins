import { FileTree } from "@pierre/trees";
import { it, expect } from "vite-plus/test";
import { revealSourceFolder } from "./sourceTree";

it("returns from a filtered file to its folder, then to the top without a selected file", () => {
  const model = new FileTree({
    paths: ["README.md", "src/lib/file.ts", "src/b.ts", "assets/icon.png"],
    flattenEmptyDirectories: false,
    initialExpansion: "closed",
    fileTreeSearchMode: "hide-non-matches",
  });
  const first = model.getFocusedPath();
  model.setSearch("file.ts");
  model.getItem("src/lib/file.ts")?.select();
  revealSourceFolder(model, "src/lib");
  expect(model.getSelectedPaths()).toEqual(["src/lib/"]);
  expect(model.getFocusedPath()).toBe("src/lib/");
  for (const path of ["src/", "src/lib/"]) {
    const item = model.getItem(path);
    expect(item && "isExpanded" in item && item.isExpanded()).toBe(true);
  }
  revealSourceFolder(model, "");
  expect(model.getSelectedPaths()).toEqual([]);
  expect(model.getFocusedPath()).toBe(first);
  model.cleanUp();
});
