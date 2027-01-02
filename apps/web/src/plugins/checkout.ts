import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  executeAtomQuery,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { fileContentRevision } from "@t3tools/shared/fileContentRevision";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { projectEnvironment } from "~/state/projects";
import { readEnvironment } from "~/state/environments";
import { randomUUID } from "~/lib/utils";
import type { Catalog } from "./catalog";

const proof = "apps/web/dist/plugins/proof.json";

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

/** Proves the checkout on this environment is the one serving the running frontend. */
export async function verifyCheckout(catalog: Catalog, environmentId: EnvironmentId) {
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
