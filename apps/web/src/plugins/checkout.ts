import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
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
import { readEnvironment } from "~/state/environments";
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

async function verifyCheckout(catalog: Catalog, environmentId: EnvironmentId) {
  const cwd = catalog.root;
  if (!cwd || readEnvironment(environmentId)?.connection.phase !== "connected")
    throw Error("Connect the T3 environment running this checkout.");
  const before = await readProof(cwd, environmentId);
  if (JSON.parse(before).installation !== catalog.installation)
    throw Error("This project belongs to a different frontend installation.");
  // Copied checkouts can have the same installation ID. Challenge the served copy.
  const nonce = randomUUID();
  const result = await runAtomCommand(appAtomRegistry, projectEnvironment.writeFile, {
    environmentId,
    input: {
      cwd,
      relativePath: proof,
      contents: JSON.stringify({ installation: catalog.installation, nonce }),
      ifRevisions: [fileContentRevision(before)],
    },
  });
  if (result._tag === "Failure") throw squashAtomCommandFailure(result);
  const response = await fetch("/plugins/proof.json", { cache: "no-store" });
  if (!response.ok || (await response.json()).nonce !== nonce)
    throw Error(
      "The selected checkout is not the running frontend. Rebuild from the desktop checkout.",
    );
}
