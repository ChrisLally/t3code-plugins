import {
  type CatalogTransfer,
  acceptTransfer,
  samePluginOrigin,
  browsePacks,
  readLibraries,
  loadLibrary,
  libraryId,
} from "./savedSources";
import { EnvironmentFolder } from "./EnvironmentFolder";
import { discoverEnvironmentPlugins, environmentSource, pluginHome } from "./environmentSource";
import { ToolDetailPopup } from "./ToolDetailDialog";
import { DialogNavItem, DialogSidebar } from "./DialogSidebar";
import {
  ServerIcon,
  FolderOpenIcon,
  GitBranchIcon,
  BlocksIcon,
  SearchIcon,
  StoreIcon,
} from "lucide-react";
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
import { PluginSources } from "./PluginSources";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import {
  Dialog,
  DialogTrigger,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogPanel,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "~/components/ui/input-group";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Spinner } from "~/components/ui/spinner";
import { toastManager } from "~/components/ui/toast";
import { PluginLogo } from "./PluginLogo";
import { PluginPackagePreview, PluginReviewLayout, PluginSourceText } from "./PluginPackagePreview";
import { catalogSearchText, pluginDisplayName } from "./catalog";
import { preparedToPackage } from "./inspectablePackage";
import {
  readCatalogLogo,
  type CatalogLogo,
  folderSource,
  githubSource,
  type Choice,
  type EnvironmentOrigin,
  type Prepared,
  type Source,
} from "./installSource";
import { pluginManagement, usePluginState } from "./registry";

type SourceTab = "Browse" | "GitHub" | "Local folder" | "Environment";

const sourceTabs: Record<
  SourceTab,
  {
    readonly icon: typeof StoreIcon;
    readonly description: string;
  }
> = {
  Browse: {
    icon: StoreIcon,
    description: "Browse plugins from your saved catalogs.",
  },
  GitHub: {
    icon: GitBranchIcon,
    description:
      "Install from a public GitHub repository, subfolder, or catalog. Requests are pinned to the reviewed commit.",
  },
  Environment: {
    icon: ServerIcon,
    description: `Choose an environment to discover plugins in ${pluginHome} or inspect another folder. Review each plugin before installing.`,
  },
  "Local folder": {
    icon: FolderOpenIcon,
    description:
      "Inspect and install a plugin or catalog directory from this device. Original files stay where they are.",
  },
};

function entryLabel(entry: Choice) {
  return pluginDisplayName({ id: entry.name });
}

function PluginCardIcon({ source }: { source: Source }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [loaded, setLoaded] = useState<{ source: Source; logo?: CatalogLogo; error?: string }>();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- observe the mounted card so large catalogs only fetch visible logos
  useEffect(() => {
    if (!ref.current || loaded?.source === source) return;
    let active = true;
    const observer = new IntersectionObserver(([card]) => {
      if (!card?.isIntersecting) return;
      observer.disconnect();
      void readCatalogLogo(source)
        .then((logo) => {
          if (active && logo) setLoaded({ source, logo });
        })
        .catch((cause) => {
          if (active)
            setLoaded({
              source,
              error: cause instanceof Error ? cause.message : "Could not load plugin logo.",
            });
        });
    });
    observer.observe(ref.current);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [source, loaded]);
  const logo = loaded?.source === source ? loaded.logo : undefined;
  const artwork = (
    <span
      ref={ref}
      className="flex size-9 shrink-0 items-center justify-center rounded-lg border bg-muted/40"
    >
      <PluginLogo card={logo} />
    </span>
  );
  return loaded?.source === source && loaded.error ? (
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
  readonly entries: readonly (Choice & { library?: string })[];
  readonly filter: string;
  readonly onFilterChange: (value: string) => void;
  readonly installedIds: ReadonlyMap<string, { origin: Source["origin"]; enabled: boolean }>;
  readonly disabled: boolean;
  readonly empty: string;
  readonly onSelect: (entry: Choice) => void;
}) {
  const needle = filter.trim().toLowerCase();
  function status(entry: Choice) {
    const installed = installedIds.get(entry.name);
    if (!installed) return null;
    if (!samePluginOrigin(installed.origin, entry.source.origin)) return "ID in use";
    return installed.enabled ? "Installed" : "Disabled";
  }
  const packs = browsePacks(entries).filter(({ pack }) =>
    [pack.title, pack.description, pack.id, ...pack.plugins]
      .join(" ")
      .toLowerCase()
      .includes(needle),
  );
  const matches = entries.filter((entry) =>
    catalogSearchText(entry.name, entryLabel(entry), entry.description, entry.keywords).includes(
      needle,
    ),
  );

  return (
    <div className="space-y-4">
      {(entries.length > 3 ||
        packs.length > 0 ||
        entries.some((entry) => entry.keywords?.length) ||
        !!filter) && (
        <InputGroup>
          <InputGroupAddon>
            <SearchIcon aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label="Filter plugins"
            placeholder="Filter plugins and packs…"
            value={filter}
            onChange={(event) => onFilterChange(event.target.value)}
          />
        </InputGroup>
      )}
      {packs.map(({ pack, members }) => {
        const library = members[0]?.library;
        return (
          <section key={JSON.stringify([library, pack.id])} className="rounded-lg border p-4">
            <div className="text-xs text-muted-foreground">
              Plugin pack · {members.length} {members.length === 1 ? "plugin" : "plugins"}
              {library && " · " + library}
            </div>
            <h3 className="mt-1 font-medium">{pack.title}</h3>
            <p className="mb-2 text-sm text-muted-foreground">{pack.description}</p>
            {members.map((entry) => (
              <button
                key={entry.name}
                type="button"
                disabled={disabled}
                onClick={() => onSelect(entry)}
                className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-60"
              >
                <span className="truncate">{entryLabel(entry)}</span>
                <Badge size="sm" variant="secondary">
                  {status(entry) ?? "Review"}
                </Badge>
              </button>
            ))}
          </section>
        );
      })}
      {packs.length > 0 && matches.length > 0 && (
        <h3 className="font-medium">Individual plugins</h3>
      )}
      {matches.length === 0 ? (
        packs.length ? null : (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            {needle ? `No plugins match “${filter.trim()}”.` : empty}
          </p>
        )
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
          {matches.map((entry) => {
            const installed = status(entry);
            return (
              <button
                type="button"
                key={JSON.stringify([entry.library, entry.source.label, entry.name])}
                disabled={disabled}
                className="flex min-w-0 cursor-pointer items-start gap-3 rounded-lg border p-4 text-start outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                onClick={() => onSelect(entry)}
              >
                <PluginCardIcon source={entry.source} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-medium">{entryLabel(entry)}</span>
                    {installed && (
                      <Badge size="sm" variant="secondary">
                        {installed}
                      </Badge>
                    )}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {entry.library ?? entry.source.label}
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

function EnvironmentPlugins({
  environmentId,
  label,
  onRefresh,
  installedIds,
  disabled,
  onSelect,
}: { onRefresh: () => void } & Pick<EnvironmentOrigin, "environmentId" | "label"> &
  Pick<Parameters<typeof CatalogCardGrid>[0], "installedIds" | "disabled" | "onSelect">) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof discoverEnvironmentPlugins>>>();
  const [filter, setFilter] = useState("");

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- release remote reads when the user leaves this environment
  useEffect(() => {
    const request = new AbortController();
    void discoverEnvironmentPlugins({ environmentId, label }, request.signal).then(
      (value) => {
        if (!request.signal.aborted) setResult(value);
      },
      (cause: unknown) => {
        if (!request.signal.aborted) setResult({ entries: [], errors: [String(cause)] });
      },
    );
    return () => request.abort();
  }, [environmentId, label]);
  return (
    <section className="space-y-3 border-t pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-medium">{pluginHome}</h3>
        <Button size="sm" variant="outline" disabled={disabled || !result} onClick={onRefresh}>
          Refresh
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Add a plugin folder here, or save other locations in Browse → Manage → Add catalog.
      </p>
      {!result && <p role="status">Looking for plugins…</p>}
      {result?.errors.map((message) => (
        <p key={message} role="alert" className="text-destructive wrap-anywhere">
          {message}
        </p>
      ))}
      {result && (result.entries.length > 0 || !result.errors.length) && (
        <CatalogCardGrid
          entries={result.entries.map((entry) => ({
            ...entry,
            library:
              entry.source.origin?.kind === "environment"
                ? entry.source.origin.path
                : entry.source.label,
          }))}
          filter={filter}
          onFilterChange={setFilter}
          installedIds={installedIds}
          disabled={disabled}
          empty="No plugins found here. Add a folder containing plugin.json, then refresh."
          onSelect={onSelect}
        />
      )}
    </section>
  );
}

function libraryList(installation?: string) {
  try {
    return { items: installation ? readLibraries(installation) : [], error: "" };
  } catch (error) {
    return { items: [], error: String(error) };
  }
}

export function InstallPluginDialog({ onClose }: { readonly onClose: () => void }) {
  const { catalog, rows, busy } = usePluginState();
  const [scan, setScan] = useState(0);
  const [tab, setTab] = useState<SourceTab>("Browse");
  const [url, setUrl] = useState("");
  const [libraries, setLibraries] = useState(() => libraryList(catalog?.installation));
  const [scope, setScope] = useState("");
  const [groups, setGroups] = useState<
    { id: string; name: string; entries?: Choice[]; errors: string[]; transfer?: CatalogTransfer }[]
  >([]);
  const [choices, setChoices] = useState<readonly Choice[]>();
  const [filter, setFilter] = useState("");
  const [review, setReview] = useState<Prepared>();
  const [trusted, setTrusted] = useState(false);
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const folder = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- stop active inspection when the installer closes
  useEffect(() => () => controller.current?.abort(), []);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- cancel in-flight catalog reads when the installer closes or the catalog list changes
  useEffect(() => {
    const request = new AbortController();
    for (const library of libraries.items) {
      if (library.hidden) continue;
      const id = libraryId(library);
      void loadLibrary(library, request.signal)
        .catch((cause: unknown) => ({
          entries: [],
          errors: [String(cause)],
        }))
        .then((result) => {
          if (!request.signal.aborted)
            setGroups((current) => [...current, { id, name: library.name, ...result }]);
        });
    }
    return () => request.abort();
  }, [libraries]);
  const sources = libraries.items
    .filter((item) => !item.hidden)
    .map(
      (item) =>
        groups.find((group) => group.id === libraryId(item)) ?? {
          id: libraryId(item),
          name: item.name,
          entries: undefined,
          errors: [],
          transfer: undefined,
        },
    );
  const options = [
    { value: "", label: "All catalogs" },
    ...sources.map(({ id, name }) => ({ value: id, label: name })),
  ];
  const visible = sources.filter((group) => !scope || scope === group.id);
  const entries = visible.flatMap((group) =>
    (group.entries ?? []).map((entry) => ({ ...entry, library: group.name })),
  );
  const pending = checking || installing;
  const disabled = pending || busy || !catalog;
  const installedIds = new Map(
    rows.map((row) => [
      row.id,
      {
        origin: row.clientInstalled ? pluginManagement.installedCopy(row.id)?.origin : undefined,
        enabled: row.enabled,
      },
    ]),
  );

  function selectTab(next: SourceTab) {
    if (installing) return;
    controller.current?.abort();
    controller.current = null;
    setChecking(false);

    setTab(next);
    setError("");
    setReview(undefined);
    setTrusted(false);
    setChoices(undefined);
    setFilter("");
  }

  async function openSource(source: (signal: AbortSignal) => Source | Promise<Source>) {
    setChecking(true);
    setError("");
    setTrusted(false);
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    try {
      const root = await source(request.signal);
      const result = await pluginManagement.inspect(root, request.signal);
      if (request.signal.aborted) return;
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
      if (request.signal.aborted || (cause instanceof DOMException && cause.name === "AbortError"))
        return;
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (controller.current === request) {
        controller.current = null;
        setChecking(false);
      }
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
  const reserved = !!item && existing && !existing.clientInstalled;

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
            description="Review a plugin from the catalog, GitHub, a connected environment or this device."
          >
            <nav
              aria-label="Installation methods"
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
                      origin={review.snapshot.origin}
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
                      <dd className="break-all">
                        {item.source ? <PluginSourceText source={item.source} /> : null}
                      </dd>
                      {item.repository && item.repository !== item.source && (
                        <>
                          <dt>Repository</dt>
                          <dd className="break-all">
                            <PluginSourceText source={item.repository} />
                          </dd>
                        </>
                      )}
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
                  onSelect={(entry) => void openSource(() => entry.source)}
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
                  <>
                    <div className="mb-4 flex items-center gap-2">
                      <Select
                        items={options}
                        value={scope}
                        onValueChange={(value) => {
                          setScope(value ?? "");
                          setFilter("");
                        }}
                      >
                        <SelectTrigger aria-label="Filter by catalog" className="min-w-0 flex-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectPopup>
                          {options.map(({ value, label }) => (
                            <SelectItem key={value} value={value}>
                              {label}
                            </SelectItem>
                          ))}
                        </SelectPopup>
                      </Select>
                      <Dialog>
                        <DialogTrigger render={<Button variant="outline" disabled={!catalog} />}>
                          Manage
                        </DialogTrigger>
                        <DialogPopup className="max-w-3xl">
                          <DialogHeader>
                            <DialogTitle>Manage catalogs</DialogTitle>
                          </DialogHeader>
                          <DialogPanel>
                            {catalog && (
                              <PluginSources
                                installation={catalog.installation}
                                libraries={libraries.items}
                                readError={libraries.error}
                                onChange={(items) => {
                                  setLibraries({ items, error: "" });
                                  setGroups([]);
                                  if (
                                    scope &&
                                    !items.some((item) => !item.hidden && libraryId(item) === scope)
                                  )
                                    setScope("");
                                }}
                              />
                            )}
                          </DialogPanel>
                        </DialogPopup>
                      </Dialog>
                    </div>
                    {libraries.error && <p role="alert">{libraries.error}</p>}
                    {visible.map((group) => (
                      <div key={group.id}>
                        {!group.entries && (
                          <p className="mb-2 text-muted-foreground">Loading {group.name}…</p>
                        )}
                        {group.transfer && catalog && (
                          <Button
                            size="sm"
                            onClick={() => {
                              if (!group.transfer) return;
                              try {
                                setLibraries({
                                  items: acceptTransfer(catalog.installation, group.transfer),
                                  error: "",
                                });
                                setGroups([]);
                              } catch (cause) {
                                setError(String(cause));
                              }
                            }}
                          >
                            Accept new owner
                          </Button>
                        )}
                        {group.errors.map((message) => (
                          <p
                            key={message}
                            role="alert"
                            className="mb-2 text-destructive wrap-anywhere"
                          >
                            {group.name} · {message}
                          </p>
                        ))}
                      </div>
                    ))}
                    {(entries.length > 0 || visible.every((group) => group.entries)) && (
                      <CatalogCardGrid
                        entries={entries}
                        filter={filter}
                        onFilterChange={setFilter}
                        installedIds={installedIds}
                        disabled={disabled}
                        empty={
                          sources.length
                            ? "No plugins available."
                            : "Choose Manage to add or show a catalog."
                        }
                        onSelect={(entry) => void openSource(() => entry.source)}
                      />
                    )}
                  </>
                ) : tab === "Environment" ? (
                  <EnvironmentFolder
                    disabled={disabled}
                    inspect={(origin) => {
                      void openSource((signal) => environmentSource(origin, signal));
                    }}
                  >
                    {(environmentId, label) => (
                      <EnvironmentPlugins
                        key={JSON.stringify([environmentId, scan])}
                        onRefresh={() => setScan((n) => n + 1)}
                        environmentId={environmentId}
                        label={label}
                        installedIds={installedIds}
                        disabled={disabled}
                        onSelect={(entry) => void openSource(() => entry.source)}
                      />
                    )}
                  </EnvironmentFolder>
                ) : tab === "GitHub" ? (
                  <form
                    className="max-w-xl space-y-4"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (url.trim()) void openSource((signal) => githubSource(url, signal));
                    }}
                  >
                    <label className="block space-y-2">
                      <span className="font-medium">Repository, folder, or catalog URL</span>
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
                      Inspect URL
                    </Button>
                  </form>
                ) : (
                  <div className="max-w-xl space-y-4">
                    <div className="rounded-lg border border-dashed p-6">
                      <div className="flex flex-col items-start gap-3">
                        <FolderOpenIcon className="size-6 text-muted-foreground" aria-hidden />
                        <div className="space-y-1">
                          <p className="font-medium">Choose a plugin or catalog folder</p>
                          <p className="text-xs text-muted-foreground">
                            Select the plugin root containing <code>plugin.json</code> and the UI
                            subfolder, or a catalog folder with <code>marketplace.json</code>.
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
