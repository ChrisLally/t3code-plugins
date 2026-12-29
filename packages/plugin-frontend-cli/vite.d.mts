export interface T3PluginOptions {
  /** Entry file exporting a default `activate(context)` function. Defaults to `"src/entry.ts"`. */
  readonly entry?: string;
  /** Standalone development surface. A project index.html takes precedence. */
  readonly preview?:
    | false
    | {
        /** Optional development-only plugin factory, relative to the Vite root. */
        readonly entry?: string;
        /** Synthetic surface props. These values are public in the development page. */
        readonly context?: Partial<import("./types.js").PluginSurfaceProps>;
      };
  /** Output path relative to Vite root. Defaults to `"com.christopherlally.t3code-plugins/index.js"`. */
  readonly outFile?: string;
  /** Maximum allowed bundle size in bytes. Defaults to 2 MiB (2,097,152 bytes). */
  readonly maxBytes?: number;
  /**
   * Additional build-specific host modules beyond `react`, `react/jsx-runtime` and
   * `~/components/ui/*`. Pass a map of `{ [moduleId]: exportNames }` for portable ESM,
   * or a RegExp / array of specifiers when building with Rolldown (`vite-plus`).
   */
  readonly extraHostModules?:
    | RegExp
    | readonly (string | RegExp)[]
    | Readonly<Record<string, readonly string[]>>;
  /** Rewrite dynamic `import("~/...")` calls inside `src/` to `globalThis.__t3PluginHost["~/..."]()`. */
  readonly lazyHostImports?: boolean;
  /** Optional path to a license file (relative to Vite root) to append alongside dependency notices. */
  readonly licenseFile?: string;
  /** File name of the emitted dependency notices asset when `licenseFile` is set. Defaults to `"licenses.md"`. */
  readonly noticesFile?: string;
}

/** Supported host UI modules and their named exports. */
export declare const supportedUiModules: Readonly<Record<string, readonly string[]>>;

/** Vite plugin for compiling a self-contained JavaScript plugin for T3 Code Desktop. */
export declare function t3Plugin(options?: T3PluginOptions): {
  name: string;
  enforce?: "pre" | "post";
  [key: string]: unknown;
};
