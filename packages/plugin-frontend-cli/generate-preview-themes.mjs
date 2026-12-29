import * as NodeFS from "node:fs";
import { htmlRenderTheme } from "../shared/src/htmlRender.ts";
import {
  T3_CODE_DARK_THEME_COLORS,
  T3_CODE_LIGHT_THEME_COLORS,
} from "../shared/src/themePalettes.ts";

// Keep the npm package independent of the T3 checkout.
const themes = {
  light: htmlRenderTheme(T3_CODE_LIGHT_THEME_COLORS, "light").variables,
  dark: htmlRenderTheme(T3_CODE_DARK_THEME_COLORS, "dark").variables,
};
const file = new URL("./preview-themes.json", import.meta.url);
if (process.argv.includes("--check")) {
  if (JSON.stringify(JSON.parse(NodeFS.readFileSync(file, "utf8"))) !== JSON.stringify(themes)) {
    throw Error(
      "Preview themes changed. Run pnpm run generate:themes in packages/plugin-frontend-cli.",
    );
  }
} else {
  NodeFS.writeFileSync(file, JSON.stringify(themes, null, 2) + "\n");
}
