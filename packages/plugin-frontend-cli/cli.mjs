#!/usr/bin/env node
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { frontendPath, install } from "./installer.mjs";

try {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== "--rollback")) {
    throw Error("Usage: t3code-plugins [--rollback]");
  }
  const root = NodePath.join(NodeOS.homedir(), ".t3", "frontends", "t3code-plugins");
  const result = await install(root, { rollback: args.length === 1 });
  console.log(result);
  console.log("T3 Code Desktop → View → Use Custom Frontend… → select this folder once");
  console.log(frontendPath(root));
} catch (error) {
  console.error("t3code-plugins:", error.message);
  process.exitCode = 1;
}
