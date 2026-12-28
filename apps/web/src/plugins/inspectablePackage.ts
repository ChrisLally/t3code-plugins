import { jsEntry, htmlEntry } from "./catalog";
import type { Prepared, Snapshot, SnapshotScreenshot, ScreenshotImage } from "./installSource";

export type InspectableFile = { readonly path: string } & (
  | { readonly contents: string }
  | { readonly image: ScreenshotImage }
  | { readonly load: () => Promise<string> }
);

export function imageFiles(
  pkg: Pick<InspectablePackage, "icon" | "darkIcon" | "screenshots">,
): InspectableFile[] {
  const images = new Map<string, ScreenshotImage>();
  if (pkg.darkIcon) images.set(pkg.darkIcon.path, pkg.darkIcon);
  if (pkg.icon) images.set(pkg.icon.path, pkg.icon);
  for (const shot of pkg.screenshots ?? []) {
    for (const image of [shot.src, shot.light, shot.dark]) {
      if (image) images.set(image.path, image);
    }
  }
  return Array.from(images, ([path, image]) => ({ path, image }));
}

export interface InspectablePackage {
  /** Only Vite's own plugin glob supplies an editable checkout path. */
  readonly checkoutDir?: string;
  readonly files: readonly InspectableFile[];
  readonly darkIcon?: ScreenshotImage;
  readonly icon?: ScreenshotImage;
  readonly readme?: string;
  readonly screenshots?: readonly SnapshotScreenshot[];
}

export function snapshotToPackage(snapshot: Snapshot, format?: "html"): InspectablePackage {
  const entryPath = format === "html" ? htmlEntry : jsEntry;
  const files: InspectableFile[] = [
    { path: entryPath, contents: snapshot.code },
    { path: "plugin.json", contents: snapshot.manifest },
    ...(snapshot.readme !== undefined ? [{ path: "README.md", contents: snapshot.readme }] : []),
    ...imageFiles(snapshot),
  ];
  return {
    files,
    ...(snapshot.darkIcon ? { darkIcon: snapshot.darkIcon } : {}),
    ...(snapshot.icon ? { icon: snapshot.icon } : {}),
    ...(snapshot.readme !== undefined ? { readme: snapshot.readme } : {}),
    ...(snapshot.screenshots?.length ? { screenshots: snapshot.screenshots } : {}),
  };
}

export function preparedToPackage(prepared: Prepared): InspectablePackage {
  return snapshotToPackage(prepared.snapshot, prepared.item.format);
}
