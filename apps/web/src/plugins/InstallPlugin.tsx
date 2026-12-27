import { ToolDetailPopup } from "./ToolDetailDialog";
import { DialogNavItem, DialogSidebar } from "./DialogSidebar";
import { FolderOpenIcon, GitBranchIcon, BlocksIcon, SearchIcon, StoreIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AppRouteModalClose } from "~/components/AppRouteModal";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
  WorkspaceBreadcrumbText,
} from "~/components/WorkspaceBreadcrumb";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";
import { Dialog } from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Spinner } from "~/components/ui/spinner";
import { toastManager } from "~/components/ui/toast";
import { PluginLogo } from "./PluginLogo";
import { PluginPackagePreview, PluginReviewLayout } from "./PluginPackagePreview";
import { pluginDisplayName } from "./catalog";
import { preparedToPackage } from "./inspectablePackage";
import {
  readCatalogLogo,
  type CatalogLogo,
  communityExamples,
  bundledChoice,
  exampleSource,
  folderSource,
  githubSource,
  type Choice,
  type Prepared,
  type Source,
} from "./installSource";
import { pluginManagement, usePluginState } from "./registry";

type CatalogEntry = Choice | (typeof communityExamples)[number];
type SourceTab = "Browse" | "GitHub" | "Local folder";

const sourceTabs: Record<
  SourceTab,
  {
    readonly icon: typeof StoreIcon;
    readonly description: string;
  }
> = {
  Browse: {
    icon: StoreIcon,
    description:
      "Browse plugins included with this frontend and community picks. Inspect screenshots and source before installing.",
  },
  GitHub: {
    icon: GitBranchIcon,
    description:
      "Install from a public GitHub repository, subfolder, or marketplace. Requests are pinned to the reviewed commit.",
  },
  "Local folder": {
    icon: FolderOpenIcon,
    description:
      "Inspect and install a plugin or marketplace directory from this device. Original files stay where they are.",
  },
};

function entryLabel(entry: CatalogEntry) {
  return pluginDisplayName({ id: entry.name });
}

function entryKind(entry: CatalogEntry): "community" | "html" | "js" {
  if ("github" in entry) return "community";
  if (entry.name === "counter" || entry.name === "github-dashboard") return "html";
  return "js";
}

function PluginCardIcon({ entry }: { entry: CatalogEntry }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [loaded, setLoaded] = useState<{ entry: Choice; logo?: CatalogLogo; error?: string }>();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- observe the mounted card so large catalogs only fetch visible logos
  useEffect(() => {
    if ("github" in entry || !ref.current || loaded?.entry === entry) return;
    let active = true;
    const observer = new IntersectionObserver(([card]) => {
      if (!card?.isIntersecting) return;
      observer.disconnect();
      void readCatalogLogo(entry.source)
        .then((logo) => {
          if (active && logo) setLoaded({ entry, logo });
        })
        .catch((cause) => {
          if (active)
            setLoaded({
              entry,
              error: cause instanceof Error ? cause.message : "Could not load plugin logo.",
            });
        });
    });
    observer.observe(ref.current);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [entry, loaded]);
  const logo = "github" in entry ? entry.logo : loaded?.entry === entry ? loaded.logo : undefined;
  const artwork = (
    <span
      ref={ref}
      className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/40"
    >
      <PluginLogo card={logo} />
    </span>
  );
  return loaded?.entry === entry && loaded.error ? (
    <SharedTooltipTrigger render={artwork} label={loaded.error} />
  ) : (
    artwork
  );
}

function CatalogCardGrid({
  entries,
  filter,
  onFilterChange,
  installedIds,
  disabled,
  empty,
  onSelect,
}: {
  readonly entries: readonly CatalogEntry[];
  readonly filter: string;
  readonly onFilterChange: (value: string) => void;
  readonly installedIds: ReadonlySet<string>;
  readonly disabled: boolean;
  readonly empty: string;
  readonly onSelect: (entry: CatalogEntry) => void;
}) {
  const needle = filter.trim().toLowerCase();
  const matches = entries.filter((entry) =>
    (entry.name + " " + entryLabel(entry) + " " + (entry.description ?? ""))
      .toLowerCase()
      .includes(needle),
  );

  return (
    <div className="space-y-4">
      {entries.length > 3 && (
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Filter plugins"
            placeholder="Filter plugins…"
            value={filter}
            onChange={(event) => onFilterChange(event.target.value)}
          />
        </InputGroup>
      )}
      {matches.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {needle ? `No plugins match “${filter.trim()}”.` : empty}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
          {matches.map((entry) => {
            const installed = installedIds.has(entry.name);
            const kind = entryKind(entry);
            return (
              <button
                type="button"
                key={entry.name}
                disabled={disabled}
                className="flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border p-4 text-start outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                onClick={() => onSelect(entry)}
              >
                <PluginCardIcon entry={entry} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-medium">{entryLabel(entry)}</span>
                    {installed && (
                      <Badge size="sm" variant="secondary">
                        Installed
                      </Badge>
                    )}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {"github" in entry
                      ? "Community · GitHub"
                      : kind === "html"
                        ? "Bundled example · HTML"
                        : "source" in entry
                          ? entry.source.label
                          : "Plugin"}
                  </span>
                  {entry.description && (
                    <span className="mt-1.5 line-clamp-2 text-xs text-muted-foreground wrap-anywhere">
                      {entry.description}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function InstallPluginDialog({ onClose }: { readonly onClose: () => void }) {
  const { catalog, rows, busy, available } = usePluginState();
  const [tab, setTab] = useState<SourceTab>("Browse");
  const [url, setUrl] = useState("");
  const [browseEntries, setBrowseEntries] = useState<readonly CatalogEntry[] | null>(null);
  const [browseError, setBrowseError] = useState("");
  const [choices, setChoices] = useState<readonly CatalogEntry[]>();
  const [filter, setFilter] = useState("");
  const [review, setReview] = useState<Prepared>();
  const [trusted, setTrusted] = useState(false);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const folder = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);

  // Load bundled examples once when opening the Browse catalog.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches bundled example catalog asynchronously on dialog mount
  useEffect(() => {
    let active = true;
    void pluginManagement
      .inspect(exampleSource)
      .then((result) => {
        if (!active) return;
        if (Array.isArray(result)) {
          setBrowseEntries([
            ...(available ?? []).map(bundledChoice),
            ...result,
            ...communityExamples,
          ]);
        } else {
          setBrowseEntries([...communityExamples]);
        }
      })
      .catch((cause) => {
        if (active) setBrowseError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      active = false;
      controller.current?.abort();
    };
  }, [available]);

  function repository(address = url) {
    controller.current?.abort();
    controller.current = new AbortController();
    return githubSource(address, controller.current.signal);
  }

  const pending = checking || installing;
  const disabled = pending || busy || !catalog;
  const installedIds = new Set(rows.map((row) => row.id));

  function selectTab(next: SourceTab) {
    if (installing) return;
    controller.current?.abort();
    setChecking(false);
    setTab(next);
    setError("");
    setReview(undefined);
    setTrusted(false);
    setChoices(undefined);
    setFilter("");
  }

  async function openSource(source: () => Source | Promise<Source>) {
    setChecking(true);
    setError("");
    setTrusted(false);
    try {
      const root = await source();
      const result = await pluginManagement.inspect(root);
      if (Array.isArray(result)) {
        if (choices) {
          throw Error("This entry points to another catalog. Select a plugin directory.");
        }
        setChoices(result);
        setFilter("");
      } else {
        setReview(result);
      }
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setChecking(false);
    }
  }

  async function install() {
    if (!review || !trusted) return;
    setError("");
    setInstalling(true);
    try {
      await pluginManagement.install(review);
      toastManager.add({
        type: "success",
        title: `Installed ${review.item.title ?? review.item.id}`,
      });
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setInstalling(false);
    }
  }

  const item = review?.item;
  const existing = item ? rows.find((row) => row.id === item.id) : undefined;
  const reserved =
    !!item && (catalog?.removed?.includes(item.id) || (existing && !existing.clientInstalled));

  const development =
    review?.snapshot.origin?.kind === "bundled" &&
    available?.some((entry) => entry.id === item?.id && entry.development);
  const reviewName = item ? pluginDisplayName(item) : undefined;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !installing) {
          controller.current?.abort();
          onClose();
        }
      }}
    >
      <ToolDetailPopup>
        <div className="flex min-h-0 flex-1 flex-col bg-background text-sm md:flex-row">
          <DialogSidebar
            title="Install plugin"
            icon={<BlocksIcon aria-hidden className="size-5 shrink-0" />}
            description="Browse examples or inspect a GitHub repository or local folder before installing a plugin on this device."
          >
            <nav
              aria-label="Plugin sources"
              className="flex flex-wrap gap-1 px-3 md:flex-col md:flex-nowrap"
            >
              {(Object.keys(sourceTabs) as SourceTab[]).map((key) => {
                const Icon = sourceTabs[key].icon;
                return (
                  <DialogNavItem
                    key={key}
                    active={tab === key}
                    disabled={installing}
                    icon={<Icon aria-hidden />}
                    label={key}
                    onSelect={() => selectTab(key)}
                  />
                );
              })}
            </nav>
          </DialogSidebar>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 border-b ps-5 pe-2">
              <WorkspaceBreadcrumb ariaLabel="Install plugin breadcrumb" className="flex-1">
                <WorkspaceBreadcrumbItem className="shrink-0">
                  <WorkspaceBreadcrumbText>Install plugin</WorkspaceBreadcrumbText>
                </WorkspaceBreadcrumbItem>
                <WorkspaceBreadcrumbSeparator />
                <WorkspaceBreadcrumbItem current={!review && !choices} className="shrink-0">
                  {review || choices ? (
                    <button
                      type="button"
                      className="cursor-pointer hover:text-foreground hover:underline"
                      disabled={installing}
                      onClick={() => {
                        setError("");
                        setReview(undefined);
                        setTrusted(false);
                        setChoices(undefined);
                      }}
                    >
                      {tab}
                    </button>
                  ) : (
                    tab
                  )}
                </WorkspaceBreadcrumbItem>
                {choices && (
                  <>
                    <WorkspaceBreadcrumbSeparator />
                    <WorkspaceBreadcrumbItem current={!review} className="shrink-0">
                      {review ? (
                        <button
                          type="button"
                          className="cursor-pointer hover:text-foreground hover:underline"
                          disabled={installing}
                          onClick={() => {
                            setError("");
                            setReview(undefined);
                            setTrusted(false);
                          }}
                        >
                          Catalog
                        </button>
                      ) : (
                        "Catalog"
                      )}
                    </WorkspaceBreadcrumbItem>
                  </>
                )}
                {reviewName && (
                  <>
                    <WorkspaceBreadcrumbSeparator />
                    <WorkspaceBreadcrumbItem current>
                      <WorkspaceBreadcrumbText>{reviewName}</WorkspaceBreadcrumbText>
                    </WorkspaceBreadcrumbItem>
                  </>
                )}
              </WorkspaceBreadcrumb>
              <div className="flex h-11 shrink-0 items-center">
                {!installing && <AppRouteModalClose />}
              </div>
            </header>

            {checking ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-muted-foreground">
                <Spinner className="size-5" />
                <p>Inspecting plugin files…</p>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    controller.current?.abort();
                    setChecking(false);
                  }}
                >
                  Cancel
                </Button>
              </div>
            ) : review && item ? (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 md:px-8 md:pb-8">
                <PluginReviewLayout
                  preview={
                    <PluginPackagePreview
                      key={item.id + ":" + item.revision}
                      item={item}
                      pkg={preparedToPackage(review)}
                    />
                  }
                >
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-medium">Review installation</h3>
                      <Badge size="sm" variant="outline">
                        {item.format === "html" ? "HTML surface" : "JavaScript"}
                      </Badge>
                      {existing && !reserved && (
                        <Badge size="sm" variant="secondary">
                          Replacing installed copy
                        </Badge>
                      )}
                    </div>
                    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-lg border bg-muted/20 p-3 text-xs [&_dt]:text-muted-foreground">
                      <dt>ID</dt>
                      <dd className="break-all font-mono">{item.id}</dd>
                      {item.author && (
                        <>
                          <dt>Author</dt>
                          <dd className="break-all">{item.author}</dd>
                        </>
                      )}
                      <dt>Source</dt>
                      <dd className="break-all">{item.source}</dd>
                      {item.format === "html" && (
                        <>
                          <dt>API origins</dt>
                          <dd className="break-all">
                            {item.connect?.join(", ") || "None (offline)"}
                          </dd>
                        </>
                      )}
                      <dt>Revision</dt>
                      <dd className="break-all font-mono">{item.revision.slice(0, 12)}</dd>
                    </dl>

                    {reserved ? (
                      <p
                        role="alert"
                        className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive"
                      >
                        This plugin ID belongs to the frontend checkout. Manage it from Settings →
                        Plugins.
                      </p>
                    ) : (
                      <>
                        {existing && (
                          <p className="text-xs text-muted-foreground wrap-anywhere">
                            Replaces the stored copy from {existing.source} on this device.
                          </p>
                        )}
                        <p className="rounded-lg border bg-muted/20 p-3 text-xs leading-relaxed text-muted-foreground">
                          {item.format === "html"
                            ? "Scripts run inside a nested sandboxed frame. WebRTC may allow network connections beyond the listed API origins. Only install from an author you trust."
                            : "JavaScript plugins run with full frontend privileges and can read conversations, access connected environments, and run commands."}
                        </p>
                        {development && (
                          <p className="text-xs leading-relaxed">
                            Development mode runs live code from this checkout, including future
                            edits. The reviewed package is saved for use outside development mode.
                          </p>
                        )}
                        <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                          <Checkbox
                            checked={trusted}
                            disabled={installing}
                            onCheckedChange={(checked) => setTrusted(checked === true)}
                          />
                          <span className="leading-snug wrap-anywhere">
                            I have reviewed the source and trust{" "}
                            {item.author ? `${reviewName} by ${item.author}` : "this plugin"}. It
                            will be enabled immediately.
                          </span>
                        </label>
                        {error && (
                          <p role="alert" className="text-xs text-destructive wrap-anywhere">
                            {error}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            disabled={disabled || !trusted}
                            onClick={() => void install()}
                          >
                            {installing
                              ? "Installing…"
                              : existing
                                ? "Replace plugin"
                                : "Install plugin"}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={installing}
                            onClick={() => {
                              setReview(undefined);
                              setTrusted(false);
                              setError("");
                            }}
                          >
                            Back
                          </Button>
                        </div>
                      </>
                    )}
                  </div>
                </PluginReviewLayout>
              </div>
            ) : choices ? (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 md:px-8 md:pb-8">
                {error && (
                  <p role="alert" className="mb-4 text-destructive wrap-anywhere">
                    {error}
                  </p>
                )}
                <CatalogCardGrid
                  entries={choices}
                  filter={filter}
                  onFilterChange={setFilter}
                  installedIds={installedIds}
                  disabled={disabled}
                  empty="No plugins found in this catalog."
                  onSelect={(entry) =>
                    void openSource(() =>
                      "github" in entry ? repository(entry.github) : entry.source,
                    )
                  }
                />
              </div>
            ) : (
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 md:px-8 md:pb-8">
                <p className="mb-4 text-muted-foreground">{sourceTabs[tab].description}</p>
                {error && (
                  <p
                    role="alert"
                    className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-destructive wrap-anywhere"
                  >
                    {error}
                  </p>
                )}

                {tab === "Browse" ? (
                  browseError ? (
                    <p role="alert" className="text-destructive">
                      {browseError}
                    </p>
                  ) : browseEntries === null ? (
                    <div className="flex items-center gap-2 py-8 text-muted-foreground">
                      <Spinner className="size-4" />
                      Loading plugins…
                    </div>
                  ) : (
                    <CatalogCardGrid
                      entries={browseEntries}
                      filter={filter}
                      onFilterChange={setFilter}
                      installedIds={installedIds}
                      disabled={disabled}
                      empty="No bundled plugins available."
                      onSelect={(entry) =>
                        void openSource(() =>
                          "github" in entry ? repository(entry.github) : entry.source,
                        )
                      }
                    />
                  )
                ) : tab === "GitHub" ? (
                  <form
                    className="max-w-xl space-y-4"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (url.trim()) void openSource(repository);
                    }}
                  >
                    <label className="block space-y-2">
                      <span className="font-medium">Repository, folder, or marketplace URL</span>
                      <Input
                        autoFocus
                        value={url}
                        disabled={disabled}
                        placeholder="https://github.com/owner/repository"
                        onChange={(event) => setUrl(event.target.value)}
                      />
                    </label>
                    <p className="text-xs text-muted-foreground">
                      Supports repository roots, single-branch tree paths (
                      <code>/tree/main/plugins/my-plugin</code>), and catalogs with{" "}
                      <code>marketplace.json</code>. Screenshots declared in{" "}
                      <code>plugin.json</code> and an optional <code>README.md</code> are loaded for
                      review.
                    </p>
                    <Button type="submit" size="sm" disabled={disabled || !url.trim()}>
                      Inspect source
                    </Button>
                  </form>
                ) : (
                  <div className="max-w-xl space-y-4">
                    <div className="rounded-lg border border-dashed p-6">
                      <div className="flex flex-col items-start gap-3">
                        <FolderOpenIcon className="size-6 text-muted-foreground" aria-hidden />
                        <div className="space-y-1">
                          <p className="font-medium">Choose a plugin or marketplace folder</p>
                          <p className="text-xs text-muted-foreground">
                            Select a folder containing <code>plugin.json</code> alongside{" "}
                            <code>index.js</code> or <code>index.html</code> (plus optional{" "}
                            <code>README.md</code> and PNG/JPEG/WebP screenshots), or a catalog
                            folder with <code>marketplace.json</code>.
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={disabled}
                          onClick={() => folder.current?.click()}
                        >
                          <FolderOpenIcon aria-hidden />
                          Choose folder…
                        </Button>
                        <input
                          type="file"
                          hidden
                          multiple
                          ref={folder}
                          {...{ webkitdirectory: "" }}
                          onChange={(event) => {
                            const files = Array.from(event.currentTarget.files ?? []);
                            event.currentTarget.value = "";
                            if (files.length) void openSource(() => folderSource(files));
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </ToolDetailPopup>
    </Dialog>
  );
}
