import { expect, it } from "vite-plus/test";
import { matchCheckout } from "./matchCheckout";

it("finds the remote checkout without a project, ignoring inaccessible and unrelated paths", async () => {
  const result = await matchCheckout("running", ["desktop", "other", "remote"], async (id) => {
    if (id === "desktop") throw Error("missing");
    return JSON.stringify({
      installation: id === "remote" ? "running" : "different",
      nonce: "previous",
    });
  });
  expect(result).toBe("remote");
});

it("keeps disconnected, invalid and ambiguous installations read-only", async () => {
  await expect(matchCheckout("running", [], async () => "")).rejects.toThrow(/read-only/);
  await expect(matchCheckout("running", ["other"], async () => "invalid")).rejects.toThrow(
    /read-only/,
  );
  await expect(
    matchCheckout("running", ["a", "b"], async () => JSON.stringify({ installation: "running" })),
  ).rejects.toThrow(/Multiple/);
});
