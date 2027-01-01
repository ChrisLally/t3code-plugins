import type { EnvironmentOrigin } from "../installation/installSource";

export type DevelopmentStatus = "checking" | "current" | "available" | { error: string };

/** One shape for ordinary plugins and Plugin Manager, so the catalog renders one control. */
export type DevelopmentControls = {
  /** The folder in use. Undefined while development mode is off. */
  origin: EnvironmentOrigin | undefined;
  /** Set when the original runs because the development copy failed. */
  fallback?: boolean;
  state:
    | "off"
    | "paused"
    | "reload"
    | "disconnected"
    | "updates-off"
    | "enabled"
    | DevelopmentStatus;
  /** Check the folder now. Undefined when a check cannot run. */
  check: (() => void) | undefined;
  /** Return to the original installation. Reloads the page when running code must be replaced. */
  stop: () => Promise<void>;
};
