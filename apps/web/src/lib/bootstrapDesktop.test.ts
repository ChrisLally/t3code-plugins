import { expect, it, vi } from "vite-plus/test";

import * as bootError from "./bootError";

it("stops before loading main if the desktop profile requires a migration", async () => {
  const showBootError = vi.spyOn(bootError, "showBootError").mockImplementation(() => {});
  vi.stubGlobal("window", Object.assign(new EventTarget(), { desktopBridge: {} }));
  vi.stubGlobal("indexedDB", {
    databases: async () => [{ name: "t3code:connection-runtime", version: 4 }],
  });
  try {
    const { boot } = await import("../bootstrap");
    await boot;
    expect(showBootError).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("t3code:connection-runtime") }),
    );
  } finally {
    showBootError.mockRestore();
    vi.unstubAllGlobals();
  }
});
