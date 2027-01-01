declare module "virtual:plugin-host" {
  const modules: Record<string, unknown>;
  export default modules;
}
declare module "virtual:plugin-manager" {
  export const modules: Record<string, unknown>;
  export const bundled: import("./installSource").Snapshot;
}
