import {
  CheckIcon,
  ChevronRightIcon,
  Code2Icon,
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  FolderTree,
  WrapTextIcon,
} from "lucide-react";
import { fileBreadcrumbs } from "~/components/files/filePath";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { TooltipPath } from "~/components/ui/tooltip";
import { useRemoteOpenState } from "~/remoteOpen";
import { useAtomValue } from "@effect/atom-react";
import { primaryEnvironmentIdAtom, hostEnvironmentIdAtom } from "~/state/primaryEnvironment";
import { Fragment, use, type ReactNode } from "react";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { OpenInPicker } from "~/components/chat/OpenInPicker";
import {
  fileManagerActionForPath,
  shouldShowOpenInPicker,
} from "~/components/chat/OpenInPicker.logic";
import {
  FILE_SURFACE_SUBHEADER_CLASS,
  FileSurfaceAction,
} from "~/components/files/fileSurfaceChrome";
import { useCopyToClipboard } from "~/hooks/useCopyToClipboard";
import { useEnvironment } from "~/state/environments";
import { SourceTreeContext } from "./sourceTreeContext";

export type SourceLocation = { environmentId: EnvironmentId; absolutePath: string };

export function useSourceEditorPickerConfig(location: SourceLocation | undefined) {
  const environment = useEnvironment(location?.environmentId ?? null);
  const config = environment?.serverConfig;
  const remote = useRemoteOpenState(location?.environmentId ?? null);
  const primaryEnvironmentId = useAtomValue(primaryEnvironmentIdAtom);
  const hostEnvironmentId = useAtomValue(hostEnvironmentIdAtom);
  if (!location) return null;
  if (
    !shouldShowOpenInPicker({
      activeProjectName: location.absolutePath,
      activeThreadEnvironmentId: location.environmentId,
      primaryEnvironmentId,
      hostEnvironmentId,
      remoteOpenMode: remote.mode,
    })
  )
    return null;
  if (!config || environment.connection.phase !== "connected") return null;
  return config;
}

export function SourceEditorPicker({
  environmentId,
  absolutePath,
  isFolder = false,
  tooltipTitle,
}: SourceLocation & { readonly isFolder?: boolean; readonly tooltipTitle?: string }) {
  const config = useSourceEditorPickerConfig({ environmentId, absolutePath });
  if (!config) return null;
  return (
    <OpenInPicker
      environmentId={environmentId}
      availableEditors={config.availableEditors}
      openFavoriteEditorShortcutLabel={null}
      enableShortcut={false}
      primaryTooltip={
        <span className="flex flex-col gap-1">
          <span>
            {tooltipTitle ??
              (isFolder
                ? "Open source folder in preferred editor"
                : "Open original file in preferred editor")}
          </span>
          <TooltipPath>{absolutePath}</TooltipPath>
        </span>
      }
      openInCwd={absolutePath}
      openInCwdIsFile={!isFolder}
      compact
      fileManagerAction={fileManagerActionForPath({
        isFolder,
        isSettled: true,
        canReveal: config.shellRevealInFileManager === true,
      })}
    />
  );
}

export function SourceFileHeader({
  path,
  root,
  location,
  installedCopy,
  notice,
  contents,
  image,
  wordWrap,
  toggleWrap,
  rendered,
  togglePreview,
  children,
}: {
  path: string;
  root?: string | undefined;
  installedCopy?: boolean;
  notice?: string | undefined;
  location?: SourceLocation | undefined;
  contents?: string | undefined;
  image?: string | undefined;
  wordWrap: boolean;
  toggleWrap: () => void;
  rendered?: boolean;
  togglePreview?: (() => void) | undefined;
  children?: ReactNode;
}) {
  const { copyToClipboard, isCopied } = useCopyToClipboard<string>();
  const tree = use(SourceTreeContext);
  const parts = fileBreadcrumbs(root ?? "", path).filter((part) => part.label);
  const download = () => {
    const anchor = document.createElement("a");
    const url =
      image ??
      URL.createObjectURL(new Blob([contents ?? ""], { type: "text/plain;charset=utf-8" }));
    anchor.href = url;
    anchor.download = path.split("/").at(-1) || path;
    anchor.click();
    if (!image) setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };
  return (
    <div className={FILE_SURFACE_SUBHEADER_CLASS + " overflow-x-auto"} data-surface-subheader>
      <div className="flex min-w-12 flex-1 items-center justify-end gap-1 overflow-hidden text-xs">
        {parts.map((part, i) => (
          <Fragment key={part.path}>
            {i > 0 && <ChevronRightIcon className="size-3 shrink-0 text-muted-foreground" />}
            <SharedTooltipTrigger
              label={
                <TooltipPath>
                  {part.kind === "file"
                    ? installedCopy
                      ? root + "/" + path
                      : (location?.absolutePath ?? path)
                    : part.path || part.label}
                </TooltipPath>
              }
              render={
                part.kind !== "file" && tree?.browse ? (
                  <button
                    type="button"
                    className="max-w-40 shrink-0 truncate text-muted-foreground hover:text-foreground hover:underline"
                    onClick={() => tree.browse?.(part.path)}
                  />
                ) : (
                  <span
                    className={
                      i === parts.length - 1
                        ? "min-w-12 truncate font-medium"
                        : "max-w-40 shrink-0 truncate text-muted-foreground"
                    }
                  />
                )
              }
            >
              {part.label}
            </SharedTooltipTrigger>
          </Fragment>
        ))}
        <span className="flex-auto" />
      </div>
      {installedCopy && (
        <SharedTooltipTrigger
          label={notice || "Stored in T3 on this device. Inline edits change only this copy."}
          render={
            <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground" />
          }
        >
          Installed copy
        </SharedTooltipTrigger>
      )}
      {location && <SourceEditorPicker {...location} />}
      {contents !== undefined && !rendered && (
        <FileSurfaceAction
          label={wordWrap ? "Disable word wrap" : "Enable word wrap"}
          pressed={wordWrap}
          onPress={toggleWrap}
        >
          <WrapTextIcon className="size-3.5" />
        </FileSurfaceAction>
      )}
      {togglePreview && (
        <FileSurfaceAction
          label={rendered ? "Show Markdown source" : "Preview Markdown"}
          pressed={!!rendered}
          onPress={togglePreview}
        >
          {rendered ? <Code2Icon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
        </FileSurfaceAction>
      )}
      {contents !== undefined && (
        <FileSurfaceAction
          label={isCopied ? "Copied" : "Copy contents"}
          onPress={() => void copyToClipboard(contents, path)}
        >
          {isCopied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
        </FileSurfaceAction>
      )}
      {(contents !== undefined || image) && (
        <FileSurfaceAction label="Save file" onPress={download}>
          <DownloadIcon className="size-3.5" />
        </FileSurfaceAction>
      )}
      {children}
      {tree && (
        <FileSurfaceAction
          label={tree.open ? "Hide file explorer" : "Show file explorer"}
          pressed={tree.open}
          onPress={tree.toggle}
        >
          <FolderTree className="size-3.5" />
        </FileSurfaceAction>
      )}
    </div>
  );
}
