import { expect, it } from "vite-plus/test";
import { confirmDialogsFor, resetConfirmDialogForTests } from "../confirmDialog";
import { confirmFrontendUpdate } from "./FrontendReleaseNotes";
import {
  getDesktopUpdateReleaseUrl,
  getDesktopUpdateReleaseHistoryUrl,
} from "../components/desktopUpdate.logic";
import { repo, releases, frontendNotes } from "./frontendUpdates";

const version = "0.0.0-20261229.10";
const notes = frontendNotes("0.0.0-20261229.9", version, { body: "- Preview changes" }, []);

it("links release details and history to the frontend repository", () => {
  expect(getDesktopUpdateReleaseUrl(version, repo)).toBe(releases + "/tag/v" + version);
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
