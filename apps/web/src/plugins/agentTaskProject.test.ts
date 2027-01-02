import { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";
import { findTaskProject, foldersUpward } from "./agentTaskProject";

const here = EnvironmentId.make("here");
const project = (id: string, workspaceRoot: string, environmentId = here) => ({
  id: ProjectId.make(id),
  environmentId,
  workspaceRoot,
});

describe("findTaskProject", () => {
  const projects = [
    project("catalog", "/work/catalog"),
    project("plugin", "/work/catalog/plugins/notes"),
    project("sibling", "/work/catalog/plugins/note"),
    project("elsewhere", "/work/catalog/plugins/notes/src", EnvironmentId.make("there")),
  ];
  it("picks the closest containing project on the same environment", () => {
    expect(findTaskProject(projects, here, "/work/catalog/plugins/notes/src")?.id).toBe("plugin");
    expect(findTaskProject(projects, here, "/work/other")).toBeUndefined();
  });
  it("requires an exact folder when a root is given", () => {
    expect(
      findTaskProject(projects, here, "/work/catalog/plugins", "/work/catalog/plugins"),
    ).toBeUndefined();
    expect(findTaskProject(projects, here, "/work/catalog", "/work/catalog/")?.id).toBe("catalog");
  });
});

describe("foldersUpward", () => {
  it("lists parents closest first without the filesystem root", () => {
    expect(foldersUpward("/a/b/c/")).toEqual(["/a/b/c", "/a/b", "/a"]);
    expect(foldersUpward("C:\\a\\b")).toEqual(["C:\\a\\b", "C:\\a"]);
  });
});
