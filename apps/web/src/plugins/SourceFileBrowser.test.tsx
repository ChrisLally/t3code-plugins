import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { SourceMarkdown } from "./SourceFileBrowser";

it("renders external HTTPS credits without loading README images or activating unsafe links", () => {
  const url = "https://github.com/example/project";
  const text = [
    `[Credit](${url})`,
    "![remote](https://example.org/pixel)",
    '<img src="https://example.org/pixel">',
    "[script](javascript:alert) [local](file:///a) [app](t3code://app)",
    "[relative](./LICENSE) [insecure](http://example.org) [credentials](https://user@example.org)",
  ].join("\n\n");
  const html = renderToStaticMarkup(<SourceMarkdown text={text} />);
  expect(html.match(/href="[^"]*"/g)).toEqual([`href="${url}"`]);
  expect(html).toContain('target="_blank"');
  expect(html).toContain('rel="noopener noreferrer"');
  expect(html).not.toContain("<img");
});
