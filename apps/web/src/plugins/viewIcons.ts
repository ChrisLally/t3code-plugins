import { ProjectIconOverride } from "@t3tools/contracts/project";
import * as Schema from "effect/Schema";
import { lazy } from "react";
import {
  readLocalStorageValue,
  useLocalStorage,
  writeLocalStorageValue,
} from "~/hooks/useLocalStorage";
import { createCanvas, encodeCanvasOnThisThread } from "~/lib/imageCanvas";
import { readFileAsDataUrl } from "~/lib/imageCompression";

/** T3's project icon dialog. It brings in every Lucide icon, so load it when someone opens it. */
export const IconPickerDialog = lazy(() =>
  import("~/components/settings/ProjectIconPickerDialog").then((module) => ({
    default: module.ProjectIconPickerDialog,
  })),
);

const viewIconChoice = Schema.Union([
  ProjectIconOverride,
  Schema.Struct({ kind: Schema.Literal("image"), src: Schema.String }),
  // These point at the plugin's artwork, so they follow its updates.
  Schema.Struct({ kind: Schema.Literal("logo") }),
  Schema.Struct({ kind: Schema.Literal("view"), view: Schema.String }),
]);
export type ViewIconChoice = typeof viewIconChoice.Type;

const choicesSchema = Schema.Record(Schema.String, viewIconChoice);
type Choices = typeof choicesSchema.Type;
const noChoices: Choices = {};
const choicesKey = (installation: string | undefined) =>
  `frontend.plugins.viewIcons.${installation}`;

/** `id` is a view's surface ID, or a plugin's ID for its logo. */
export function useViewIconChoice(installation: string | undefined, id: string) {
  const [choices] = useLocalStorage(choicesKey(installation), noChoices, choicesSchema);
  return choices[id];
}

/** `null` goes back to the automatic icon. */
export function saveViewIconChoice(
  installation: string,
  id: string,
  choice: ViewIconChoice | null,
) {
  const key = choicesKey(installation);
  writeLocalStorageValue(
    key,
    ({ [id]: _, ...rest }) => (choice ? { ...rest, [id]: choice } : rest),
    noChoices,
    choicesSchema,
  );
  // The write only logs when the browser refuses it, such as when storage is full.
  const saved = readLocalStorageValue(key, noChoices, choicesSchema)[id];
  if (JSON.stringify(saved) !== JSON.stringify(choice ?? undefined))
    throw Error("Could not save this icon. This device's browser storage may be full or blocked.");
}

const iconSize = 128;

/** Fits an image inside a small square PNG. An `<img>` decodes SVG, which `createImageBitmap` cannot. */
export async function readIconImage(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw Error("Could not read this image. Choose a PNG, JPEG, WebP or SVG.");
    });
    // An SVG can leave out its size.
    const width = image.naturalWidth || iconSize;
    const height = image.naturalHeight || iconSize;
    const scale = iconSize / Math.max(width, height);
    const target = createCanvas(iconSize, iconSize, "srgb");
    if (!target) throw Error("This browser could not resize the image.");
    target.context.imageSmoothingQuality = "high";
    target.context.drawImage(
      image,
      (iconSize - width * scale) / 2,
      (iconSize - height * scale) / 2,
      width * scale,
      height * scale,
    );
    const png = await encodeCanvasOnThisThread(target.canvas, "srgb", 1, "image/png");
    if (!png) throw Error("This browser could not resize the image.");
    return await readFileAsDataUrl(png);
  } finally {
    URL.revokeObjectURL(url);
  }
}
