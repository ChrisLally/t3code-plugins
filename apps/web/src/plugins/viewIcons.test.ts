import { afterEach, expect, it, vi } from "vite-plus/test";
import { saveViewIconChoice } from "./viewIcons";

const key = "frontend.plugins.viewIcons.desktop";
const icon = { kind: "lucide", name: "git-branch", color: "gray" } as const;

function stubStorage() {
  const items = new Map<string, string>();
  const storage = {
    getItem: (name: string) => items.get(name) ?? null,
    setItem: (name: string, value: string) => void items.set(name, value),
    removeItem: (name: string) => void items.delete(name),
  };
  vi.stubGlobal("window", Object.assign(new EventTarget(), { localStorage: storage }));
  return { storage, saved: () => JSON.parse(items.get(key) ?? "{}") };
}
afterEach(() => vi.unstubAllGlobals());

it("saves and resets one icon without changing the plugin's logo or other views", () => {
  const { saved } = stubStorage();
  saveViewIconChoice("desktop", "plugin:a/main", icon);
  saveViewIconChoice("desktop", "plugin:a/help", { kind: "view", view: "main" });
  saveViewIconChoice("desktop", "a", icon);
  saveViewIconChoice("desktop", "plugin:a/main", null);
  expect(saved()).toEqual({ a: icon, "plugin:a/help": { kind: "view", view: "main" } });
});

it("reports an icon the browser refused to store and keeps the previous one", () => {
  const { storage, saved } = stubStorage();
  vi.spyOn(console, "error").mockImplementation(() => {});
  saveViewIconChoice("desktop", "plugin:a/main", icon);
  storage.setItem = () => {
    throw new DOMException("Full", "QuotaExceededError");
  };
  const image = { kind: "image", src: "data:image/png;base64,AA==" } as const;
  expect(() => saveViewIconChoice("desktop", "plugin:a/main", image)).toThrow(/storage/);
  expect(saved()).toEqual({ "plugin:a/main": icon });
});
