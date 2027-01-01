import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vite-plus/test";
import { composerProps, PluginComposerSlot } from "./PluginComposerSlot";
import type { FrontendPlugin, PluginComposerProps } from "../types";
import { validatePlugins } from "../validate";

const draft = { environmentId: "local", draftId: "draft", threadId: null };
const plugins: FrontendPlugin[] = ["first", "second"].map((id) => ({
  id,
  contribute: {
    composerActions: [
      {
        id: "control",
        value: ({ draftId }: PluginComposerProps) => (
          <button type="button">
            {id}-{draftId}
          </button>
        ),
      },
    ],
    composerBanners: [
      {
        id: "control",
        value: ({ threadId }: PluginComposerProps) => (
          <p>
            {id}-{threadId}
          </p>
        ),
      },
    ],
  },
}));

it("separates ordered actions and banners and identifies drafts and saved chats", () => {
  validatePlugins(plugins);
  const props = { ...draft, composerRef: { current: null }, plugins };
  const actions = renderToStaticMarkup(<PluginComposerSlot {...props} slot="composerActions" />);
  expect(actions).toMatch(/first-draft.*second-draft/);
  expect(actions).not.toContain("<p>");
  const banners = renderToStaticMarkup(
    <PluginComposerSlot {...props} draftId={null} threadId="chat" slot="composerBanners" />,
  );
  expect(banners).toMatch(/first-chat.*second-chat/);
  // T3 hides the entire dock without an attached surface.
  expect(banners.match(/data-composer-banner-surface="attached"/g)).toHaveLength(2);
  expect(banners).not.toContain("<button");
  expect(
    renderToStaticMarkup(<PluginComposerSlot {...props} plugins={[]} slot="composerActions" />),
  ).toBe("");
});

it.each(["composerActions", "composerBanners"] as const)("validates %s entries", (slot) => {
  const control = { id: "add", value: () => null };
  expect(() =>
    validatePlugins([{ id: "test", contribute: { [slot]: [control, control] } }]),
  ).toThrow(/test\.add/);
  expect(() =>
    validatePlugins([{ id: "test", contribute: { [slot]: [{ id: "bad", value: 1 }] } }]),
  ).toThrow(slot);
});

it("retires selection, insertion, focus and file access when the composer ref is reused", async () => {
  const handle = () => ({
    insertTextAtEnd: vi.fn(() => true),
    readSelectedText: vi.fn(() => "text"),
    focusWhereLeft: vi.fn(),
    addDroppedFiles: vi.fn().mockResolvedValue(true),
  });
  const composerRef = { current: handle() };
  let mounted = true;
  const api = composerProps({ ...draft, composerRef }, () => mounted);
  expect(api.readSelectedText()).toBe("text");
  expect(api.insertTextAtEnd("a")).toBe(true);
  expect(composerRef.current.insertTextAtEnd).toHaveBeenCalledWith("a");
  api.focus();
  await expect(api.attachFiles([])).resolves.toBe(true);
  expect(composerRef.current.focusWhereLeft).toHaveBeenCalledOnce();
  expect(composerRef.current.addDroppedFiles).toHaveBeenCalledOnce();
  composerRef.current.addDroppedFiles.mockResolvedValueOnce(false);
  await expect(api.attachFiles([])).resolves.toBe(false);
  mounted = false;
  composerRef.current = handle();
  expect(api.readSelectedText()).toBeNull();
  expect(api.insertTextAtEnd("late")).toBe(false);
  api.focus();
  await expect(api.attachFiles([])).resolves.toBe(false);
  for (const method of Object.values(composerRef.current)) expect(method).not.toHaveBeenCalled();
});
