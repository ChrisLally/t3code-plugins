import { expect, it } from "vite-plus/test";
import { confirmDialogsFor, resetConfirmDialogForTests } from "../../confirmDialog";
import { confirmFrontendUpdate } from "./FrontendReleaseNotes";
import {
  getDesktopUpdateReleaseUrl,
  getDesktopUpdateReleaseHistoryUrl,
} from "../../components/desktopUpdate.logic";
import {
  repo,
  releases,
  frontendNotes,
  frontendReleaseUrl,
  frontendArchiveUrl,
} from "./frontendUpdates";

const version = "0.0.0-20261229.10";
const notes = frontendNotes("0.0.0-20261229.9", version, { body: "- Preview changes" }, []);

it("links release details and history to the frontend repository", () => {
  expect(frontendReleaseUrl(version)).toBe(releases + "/tag/frontend-v" + version);
  expect(frontendArchiveUrl(version)).toBe(
    releases + "/download/frontend-v" + version + "/t3code-plugins.zip",
  );
  expect(getDesktopUpdateReleaseUrl(version, "pingdotgg/t3code")).toBe(
    "https://github.com/pingdotgg/t3code/releases/tag/v" + version,
  );
  expect(getDesktopUpdateReleaseHistoryUrl(repo)).toBe(releases);
});

it.each([false, true])(
  "requires explicit installer approval and returns the user's response (%s)",
  async (approved) => {
    const dialogs = confirmDialogsFor(globalThis.window);
    const unregister = dialogs.subscribe(() => {});
    try {
      const pending = confirmFrontendUpdate(version, notes);
      const question = dialogs.read();
      expect(question).toMatchObject({
        status: "confirming",
        message: expect.stringContaining(version),
        details: expect.objectContaining({
          props: expect.objectContaining({ notes, version, embedded: true }),
        }),
      });
      dialogs.respond(question, approved);
      await expect(pending).resolves.toBe(approved);
    } finally {
      unregister();
      resetConfirmDialogForTests();
    }
  },
);
