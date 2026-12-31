import * as NodeFS from "node:fs";
import { initWasm } from "@resvg/resvg-wasm";
import { renderCard } from "./socialCard.ts";
await initWasm(
  NodeFS.readFileSync(new URL(import.meta.resolve("@resvg/resvg-wasm/index_bg.wasm"))),
);
const fonts = ["400Regular", "700Bold"].map((name) =>
  NodeFS.readFileSync(`../mobile-nitro/src/assets/fonts/DMSans_${name}.ttf`),
);
NodeFS.writeFileSync(
  `${process.argv[2] ?? "dist"}/og/index.png`,
  renderCard(NodeFS.readFileSync("public/logo.svg", "utf8"), fonts),
);
