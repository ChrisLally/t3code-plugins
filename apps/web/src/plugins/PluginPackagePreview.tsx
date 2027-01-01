import { PluginLogo } from "./PluginLogo";
import { usePluginFolderLocation, usePluginSourceLocation } from "./usePluginSourceLocation";
import type { InstallOrigin, Snapshot } from "./installSource";
import { SourceFileBrowser, SourceMarkdown, SourcePreview } from "./SourceFileBrowser";
import { SourceEditorPicker, useSourceEditorPickerConfig } from "./SourceFileHeader";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ExpandIcon,
  ExternalLinkIcon,
  ImageIcon,
  MoonIcon,
  SunIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  formatSourceUrlLabel,
  pluginDisplayName,
  pluginSourceWebUrl,
  type Installed,
} from "./catalog";
import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { Dialog, DialogPopup, DialogTitle } from "~/components/ui/dialog";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { ToggleGroup, ToggleGroupItem } from "~/components/ui/toggle-group";
import { useTheme } from "~/hooks/useTheme";
import { cn } from "~/lib/utils";
import type { InspectableFile, InspectablePackage } from "./inspectablePackage";
import type { ScreenshotImage, SnapshotScreenshot } from "./installSource";

export function PluginReviewLayout({
  preview,
  children,
}: {
  readonly preview: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex min-h-full flex-col-reverse justify-end gap-6 lg:h-full lg:flex-row lg:justify-start">
      <div className="flex min-w-0 flex-col lg:min-h-0 lg:flex-1">{preview}</div>
      <div className="shrink-0 lg:w-80 lg:overflow-y-auto">{children}</div>
    </div>
  );
}

type PreviewTab = "Overview" | "Source";

export function PluginSourceText({ source }: { readonly source: string }) {
  const parsed = URL.parse(source.trim());
  if (parsed && parsed.protocol === "https:" && parsed.hostname) {
    return (
      <a
        href={parsed.href}
        target="_blank"
        rel="noreferrer noopener"
        className="break-all text-foreground underline-offset-2 hover:underline"
      >
        {source}
      </a>
    );
  }
  return <>{source}</>;
}

export function PluginSourceJump({
  item,
  origin,
  label,
  className,
}: {
  readonly item: Pick<Installed, "repository" | "source">;
  readonly origin?: InstallOrigin | undefined;
  readonly label?: string;
  readonly className?: string;
}) {
  const webUrl = pluginSourceWebUrl(item);
  const folder = usePluginFolderLocation(origin);
  const canOpenFolder = Boolean(useSourceEditorPickerConfig(folder?.location));
  if (!webUrl && !canOpenFolder) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs", className)}>
      {label && <span className="text-muted-foreground">{label}</span>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {folder && canOpenFolder && (
          <SourceEditorPicker
            {...folder.location}
            isFolder
            tooltipTitle={
              folder.isProject
                ? "Open project in preferred editor"
                : "Open source folder in preferred editor"
            }
          />
        )}
        {webUrl && (
          <SharedTooltipTrigger
            label={webUrl}
            render={
              <InlineButton
                render={<a href={webUrl} target="_blank" rel="noreferrer noopener" />}
              />
            }
          >
            {formatSourceUrlLabel(webUrl)}
            <ExternalLinkIcon aria-hidden className="size-3" />
          </SharedTooltipTrigger>
        )}
      </div>
    </div>
  );
}

export function PluginOverview({
  item,
  pkg,
  origin,
  children,
}: {
  readonly children?: ReactNode;
  readonly item: Installed;
  readonly pkg: InspectablePackage | null;
  readonly origin?: InstallOrigin | undefined;
}) {
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-4">
        <PluginLogo item={item} pkg={pkg} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold wrap-anywhere">{pluginDisplayName(item)}</h3>
            {item.version && (
              <Badge size="sm" variant="outline">
                {item.version}
              </Badge>
            )}
            {item.license && (
              <Badge
                size="sm"
                variant="outline"
                className="max-w-full whitespace-normal wrap-anywhere"
              >
                {item.license} license
              </Badge>
            )}
          </div>
          {item.author && (
            <p className="text-sm text-muted-foreground wrap-anywhere">By {item.author}</p>
          )}
          {item.description && (
            <p className="text-sm leading-relaxed wrap-anywhere">{item.description}</p>
          )}
          <PluginSourceJump item={item} origin={origin} className="pt-1" />
        </div>
      </div>
      {children}
      {pkg?.screenshots?.length ? <ScreenshotGallery screenshots={pkg.screenshots} /> : null}
      {pkg?.readme?.trim() && (
        <div className="border-t pt-5">
          <SourceMarkdown text={pkg.readme} />
        </div>
      )}
    </div>
  );
}

export function PluginPackagePreview({
  item,
  pkg,
  origin,
}: {
  readonly item: Installed;
  readonly pkg: InspectablePackage;
  readonly origin?: InstallOrigin | undefined;
}) {
  const [tab, setTab] = useState<PreviewTab>("Overview");
  const views: { id: PreviewTab; label: string }[] = [
    { id: "Overview", label: "Overview" },
    ...(pkg.files.length > 0
      ? [{ id: "Source" as const, label: `Source (${pkg.files.length})` }]
      : []),
  ];
  const activeTab = views.some((view) => view.id === tab) ? tab : (views[0]?.id ?? "Source");

  return (
    <section aria-label="Plugin preview" className="flex min-h-0 flex-1 flex-col gap-3">
      {views.length > 1 && (
        <ToggleGroup
          aria-label="Preview"
          className="shrink-0"
          value={[activeTab]}
          onValueChange={([next]) => {
            const selected = views.find((item) => item.id === next);
            if (selected) setTab(selected.id);
          }}
        >
          {views.map((item) => (
            <ToggleGroupItem key={item.id} value={item.id}>
              {item.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      {activeTab === "Source" ? (
        <PluginSourceFiles item={item} origin={origin} root={item.id} files={pkg.files} />
      ) : (
        <div className="min-h-0 flex-1 space-y-5 rounded-lg border p-5 lg:overflow-y-auto lg:overscroll-contain">
          <PluginOverview item={item} pkg={pkg} origin={origin} />
        </div>
      )}
    </section>
  );
}

function resolveScreenshotImage(
  shot: SnapshotScreenshot,
  theme: "light" | "dark",
): ScreenshotImage | undefined {
  return shot[theme] ?? shot.src ?? shot.dark ?? shot.light;
}

function screenshotKey(shot: SnapshotScreenshot, index: number) {
  return shot.src?.path ?? shot.dark?.path ?? shot.light?.path ?? String(index);
}

export function ScreenshotGallery({
  screenshots,
}: {
  readonly screenshots: readonly SnapshotScreenshot[];
}) {
  const { resolvedTheme } = useTheme();
  const [themeOverride, setThemeOverride] = useState<"light" | "dark" | null>(null);
  const [index, setIndex] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const previewTheme = themeOverride ?? resolvedTheme;
  const current = screenshots[index] ?? screenshots[0];
  const image = current ? resolveScreenshotImage(current, previewTheme) : undefined;
  if (!current || !image) return null;
  const multiple = screenshots.length > 1;
  const hasThemePair = Boolean(current.light && current.dark);
  const singleThemeLabel = !hasThemePair
    ? current.dark && !current.light && !current.src
      ? "Dark"
      : current.light && !current.dark && !current.src
        ? "Light"
        : null
    : null;
  const prev = () => setIndex((i) => (i - 1 + screenshots.length) % screenshots.length);
  const next = () => setIndex((i) => (i + 1) % screenshots.length);

  const themeToggle = hasThemePair ? (
    <ToggleGroup
      aria-label="Screenshot theme"
      size="sm"
      value={[previewTheme]}
      onValueChange={([value]) => {
        if (value === "light" || value === "dark") setThemeOverride(value);
      }}
    >
      <ToggleGroupItem value="light" aria-label="Light mode screenshot">
        <SunIcon className="size-3.5" aria-hidden />
        Light
      </ToggleGroupItem>
      <ToggleGroupItem value="dark" aria-label="Dark mode screenshot">
        <MoonIcon className="size-3.5" aria-hidden />
        Dark
      </ToggleGroupItem>
    </ToggleGroup>
  ) : null;

  return (
    <div className="space-y-2.5">
      <div className="group relative overflow-hidden rounded-lg border bg-muted/30">
        <div className="flex max-h-[22rem] min-h-44 items-center justify-center p-2">
          <img
            src={image.dataUrl}
            alt={current.alt ?? `Plugin screenshot ${index + 1}`}
            className="max-h-[21rem] w-full rounded object-contain"
          />
        </div>
        <Button
          type="button"
          size="icon-xs"
          variant="media-action"
          aria-label="Expand screenshot"
          className="absolute top-2.5 right-2.5"
          onClick={() => setExpanded(true)}
        >
          <ExpandIcon className="size-3.5" aria-hidden />
        </Button>
        {multiple && (
          <>
            <Button
              type="button"
              size="icon-xs"
              variant="media-navigation"
              aria-label="Previous screenshot"
              className="absolute top-1/2 left-2.5 -translate-y-1/2"
              onClick={prev}
            >
              <ChevronLeftIcon className="size-3.5" aria-hidden />
            </Button>
            <Button
              type="button"
              size="icon-xs"
              variant="media-navigation"
              aria-label="Next screenshot"
              className="absolute top-1/2 right-2.5 -translate-y-1/2"
              onClick={next}
            >
              <ChevronRightIcon className="size-3.5" aria-hidden />
            </Button>
          </>
        )}
      </div>
      {(current.alt || multiple || hasThemePair || singleThemeLabel) && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex min-w-0 flex-1 items-center gap-1.5 truncate">
            <ImageIcon className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{current.alt ?? image.path}</span>
          </span>
          <div className="flex shrink-0 items-center gap-2">
            {singleThemeLabel && <span className="text-muted-foreground">{singleThemeLabel}</span>}
            {themeToggle}
            {multiple && (
              <span className="tabular-nums">
                {index + 1} / {screenshots.length}
              </span>
            )}
          </div>
        </div>
      )}
      {multiple && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {screenshots.map((shot, i) => {
            const thumb = resolveScreenshotImage(shot, previewTheme);
            if (!thumb) return null;
            return (
              <button
                key={screenshotKey(shot, i)}
                type="button"
                aria-label={shot.alt ?? `View screenshot ${i + 1}`}
                aria-pressed={i === index}
                onClick={() => setIndex(i)}
                className={cn(
                  "h-14 w-24 shrink-0 cursor-pointer overflow-hidden rounded-md border bg-muted/30 p-0.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  i === index
                    ? "border-primary ring-1 ring-inset ring-primary/40"
                    : "border-border/60 opacity-75 hover:opacity-100",
                )}
              >
                <img src={thumb.dataUrl} alt="" className="h-full w-full rounded-sm object-cover" />
              </button>
            );
          })}
        </div>
      )}
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogPopup className="max-w-5xl">
          <DialogTitle className="sr-only">{current.alt ?? `Screenshot ${index + 1}`}</DialogTitle>
          <div className="space-y-3 p-3">
            <div className="flex max-h-[80dvh] items-center justify-center overflow-hidden rounded-lg bg-muted/20 p-2">
              <img
                src={image.dataUrl}
                alt={current.alt ?? `Plugin screenshot ${index + 1}`}
                className="max-h-[76dvh] w-full rounded object-contain"
              />
            </div>
            {(current.alt || multiple || hasThemePair) && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-1 text-xs text-muted-foreground">
                <span className="truncate">{current.alt ?? image.path}</span>
                <div className="flex shrink-0 items-center gap-2">
                  {themeToggle}
                  {multiple && (
                    <>
                      <Button size="xs" variant="outline" onClick={prev}>
                        Previous
                      </Button>
                      <span className="tabular-nums">
                        {index + 1} / {screenshots.length}
                      </span>
                      <Button size="xs" variant="outline" onClick={next}>
                        Next
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </DialogPopup>
      </Dialog>
    </div>
  );
}

export function PluginSourceFiles({
  item,
  snapshot,
  origin,
  files,
  root,
  editing,
  onEditing,
  onReview,
}: {
  item?: Pick<Installed, "repository" | "source"> | undefined;
  files: readonly InspectableFile[];
  root: string;
  snapshot?: Snapshot | undefined;
  origin?: InstallOrigin | undefined;
  editing?: boolean;
  onEditing?: (value: boolean) => void;
  onReview?: ((path: string, text: string) => Promise<void>) | undefined;
}) {
  const [path, setPath] = useState<string>();
  const file = files.find((item) => item.path === path);
  const external = usePluginSourceLocation(snapshot, file);
  const effectiveOrigin = origin ?? snapshot?.origin;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {item && (
        <PluginSourceJump
          item={item}
          origin={effectiveOrigin}
          label="Original source"
          className="justify-between rounded-lg border bg-muted/20 px-3 py-1.5"
        />
      )}
      <SourceFileBrowser
        paths={files.map((item) => item.path)}
        path={file?.path}
        onBrowse={() => setPath(undefined)}
        onSelect={setPath}
        lockSelection={editing}
        label="Plugin files"
      >
        {file && (
          <SourcePreview
            key={file.path}
            file={file}
            root={root}
            location={external?.location}
            installedCopy={!!snapshot}
            notice={external?.message}
            onReview={onEditing && onReview ? (text) => onReview(file.path, text) : undefined}
            onEditing={onEditing}
          />
        )}
      </SourceFileBrowser>
    </div>
  );
}
