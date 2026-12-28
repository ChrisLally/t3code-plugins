#!/usr/bin/env node
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { install } from "./installer.mjs";

try {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== "--rollback")) {
    throw Error("Usage: t3code-plugins [--rollback]");
  }
  const root = NodePath.join(NodeOS.homedir(), ".t3code-plugins");
  const result = await install(root, { rollback: args.length === 1 });
  console.log(result);
  console.log("In T3 Code Desktop, select this folder once under View → Use Custom Frontend…");
  console.log(NodePath.join(root, "frontend"));
} catch (error) {
  console.error("t3code-plugins:", error.message);
  process.exitCode = 1;
}
