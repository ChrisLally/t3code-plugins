import { useState, useEffect } from "react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { matchCheckout } from "./matchCheckout";
import {
  executeAtomQuery,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { localEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { readProjects, waitForProject } from "~/state/entities";
import { readEnvironment, useConnectedEnvironmentIds } from "~/state/environments";
import { newProjectId, randomUUID } from "~/lib/utils";
import type { Catalog } from "./catalog";

const proof = "apps/web/dist/plugins/proof.json";

export async function checkoutProject(catalog: Catalog, register: boolean) {
  const environmentId = appAtomRegistry.get(localEnvironmentIdAtom);
  if (!environmentId) throw Error("Connect the local T3 environment.");
  await verifyCheckout(catalog, environmentId);
  const cwd = catalog.root;
  const matches = readProjects().filter(
    (p) => p.environmentId === environmentId && p.workspaceRoot === cwd,
  );
  if (matches.length > 1) throw Error("More than one project matches this checkout.");
  let projectId = matches[0]?.id;
  if (!projectId) {
    if (!register) throw Error("Open the checkout as a T3 project first.");
    projectId = newProjectId();
    const create = await runAtomCommand(appAtomRegistry, projectEnvironment.create, {
      environmentId,
      input: {
        projectId,
        title: "T3 frontend",
        workspaceRoot: cwd,
        createWorkspaceRootIfMissing: false,
        defaultModelSelection: null,
      },
    });
    if (create._tag === "Failure") throw squashAtomCommandFailure(create);
    await waitForProject({ environmentId, projectId });
  }
  return { environmentId, projectId };
}

async function readProof(cwd: string, environmentId: EnvironmentId) {
  const result = await executeAtomQuery(
    appAtomRegistry,
    projectEnvironment.readFile({ environmentId, input: { cwd, relativePath: proof } }),
    { label: "Read frontend installation proof", reportFailure: false, refresh: true },
  );
  if (result._tag === "Failure") throw squashAtomCommandFailure(result);
  if (result.value.truncated) throw Error("Incomplete frontend installation proof.");
  return result.value.contents;
}

export function useSourceCheckout(catalog: Catalog | undefined) {
  const ids = useConnectedEnvironmentIds();
  const root = catalog?.root;
  const installation = catalog?.installation;
  const [result, setResult] = useState<{
    root: string;
    installation: string;
    ids: typeof ids;
    environmentId?: EnvironmentId;
    error?: string;
  }>();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- recheck the served checkout when environments reconnect
  useEffect(() => {
    if (!root || !installation) return;
    let active = true;
    const key = { root, installation, ids };
    void matchCheckout(installation, ids, (id) => readProof(root, id)).then(
      (environmentId) => {
        if (active) setResult({ ...key, environmentId });
      },
      (cause: unknown) => {
        if (active)
          setResult({ ...key, error: cause instanceof Error ? cause.message : String(cause) });
      },
    );
    return () => {
      active = false;
    };
  }, [root, installation, ids]);
  return result &&
    result.root === root &&
    result.installation === installation &&
    result.ids === ids
    ? result
    : undefined;
}

export async function verifyCheckout(catalog: Catalog, environmentId: EnvironmentId) {
  const cwd = catalog.root;
  if (!cwd || readEnvironment(environmentId)?.connection.phase !== "connected")
    throw Error("Connect the T3 environment running this checkout.");
  const write = async (
    relativePath: string,
    previous: string,
    contents: string,
    directory = cwd,
  ) => {
    const result = await runAtomCommand(appAtomRegistry, projectEnvironment.writeFile, {
      environmentId,
      input: {
        cwd: directory,
        relativePath,
        contents,
        ifRevisions: [fileContentRevision(previous)],
      },
    });
    if (result._tag === "Failure")
      throw new Error(
        "Cannot save. Check permissions and reopen the file to review concurrent edits.",
        { cause: squashAtomCommandFailure(result) },
      );
  };
  const before = await readProof(cwd, environmentId);
  if (JSON.parse(before).installation !== catalog.installation)
    throw Error("This project belongs to a different frontend installation.");
  // Copied checkouts can have the same installation ID. Challenge the served copy.
  const nonce = randomUUID();
  await write(proof, before, JSON.stringify({ installation: catalog.installation, nonce }));
  const response = await fetch("/plugins/proof.json", { cache: "no-store" });
  if (!response.ok || (await response.json()).nonce !== nonce)
    throw Error(
      "The selected checkout is not the running frontend. Rebuild from the desktop checkout.",
    );
  return {
    saveSource: write,
  };
}
