import { FileTree, useFileTree, useFileTreeSearch } from "@pierre/trees/react";
import { isMarkdownPreviewFile } from "~/components/files/filePreviewMode";
import { InputGroup, InputGroupInput } from "~/components/ui/input-group";
import { T3_PIERRE_ICONS } from "~/pierre-icons";
import {
  PIERRE_TREE_UNSAFE_CSS,
  pierreTreeStyle,
  titleClippedPierreTreeRow,
} from "~/pierre-tree-theme";
import { useState, useEffect, lazy, Suspense, type ReactNode } from "react";
import { PencilIcon } from "lucide-react";
import { pluginReadmeUrl } from "../catalog";
import { SourceFileHeader, type SourceLocation } from "./SourceFileHeader";
import { revealSourceFolder } from "./sourceTree";
import { SourceTreeContext } from "./sourceTreeContext";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { Button } from "~/components/ui/button";
import { maskMarkdownFrontmatter } from "@t3tools/shared/markdownFrontmatter";
import { createMarkdownRenderer } from "~/components/chat/markdownRenderer";
import { FileSurfaceAction } from "~/components/files/fileSurfaceChrome";
import { Spinner } from "~/components/ui/spinner";

import { useClientSettings } from "~/hooks/useSettings";
import { useTheme } from "~/hooks/useTheme";
import type { InspectableFile } from "./inspectablePackage";

export const SourceCodeFile = lazy(() => import("./SourceCodeFile"));

const markdownRenderer = createMarkdownRenderer({
  markdown: {
    math: false,
    breaks: false,
    escapeHtml: true,
    insights: false,
    extensions: {},
  },
  components: {
    a: ({ href, children }) =>
      href ? (
        <SharedTooltipTrigger
          label={href}
          render={<a href={href} target="_blank" rel="noopener noreferrer" className="underline" />}
        >
          {children}
        </SharedTooltipTrigger>
      ) : (
        <span>{children}</span>
      ),
    img: ({ alt }) => <span>{alt || "[image]"}</span>,
  },
  urlTransform: (url, key, node) =>
    node.tagName === "a" && key === "href" ? (pluginReadmeUrl(url) ?? "") : "",
});

export function SourceMarkdown({ text }: { readonly text: string }) {
  return (
    <article className="chat-markdown max-w-3xl text-sm leading-relaxed wrap-anywhere">
      {markdownRenderer.element(markdownRenderer.parse(maskMarkdownFrontmatter(text)))}
    </article>
  );
}

type BrowserProps = {
  paths: string[];
  path: string | undefined;
  onBrowse?: () => void;
  onSelect: (path: string) => void;
  label: string;
  disabled?: boolean;
  lockSelection?: boolean | undefined;
  children: ReactNode;
};

export function SourceFileBrowser(props: BrowserProps) {
  // Pierre reads the path list and initial selection when it creates the model.
  return <Browser key={JSON.stringify(props.paths)} {...props} />;
}

function Browser({
  paths,
  path,
  onSelect,
  onBrowse,
  label,
  disabled,
  lockSelection,
  children,
}: BrowserProps) {
  const { resolvedTheme } = useTheme();
  const [open, setOpen] = useState(true);
  const [query, setQuery] = useState("");
  const { model } = useFileTree({
    paths,
    density: "compact",
    initialExpansion: onBrowse ? "closed" : "open",
    initialSelectedPaths: path && paths.includes(path) ? [path] : [],
    flattenEmptyDirectories: !onBrowse,
    icons: T3_PIERRE_ICONS,
    unsafeCSS: PIERRE_TREE_UNSAFE_CSS,
    search: false,
    fileTreeSearchMode: "hide-non-matches",
    onSearchChange(value) {
      if (value === null) setQuery("");
    },
    onSelectionChange(selected) {
      const next = selected.at(-1);
      if (next && !next.endsWith("/")) onSelect(next);
    },
  });
  const search = useFileTreeSearch(model);
  const browse = (folder: string) => {
    setOpen(true);
    setQuery("");
    revealSourceFolder(model, folder);
    onBrowse?.();
  };

  return (
    <div
      inert={disabled}
      className="@container flex min-h-96 flex-1 overflow-hidden rounded-lg border"
    >
      <div className="flex min-w-0 flex-1 flex-col @lg:flex-row">
        <div
          inert={lockSelection}
          className={
            (open ? "flex" : "hidden") +
            " min-h-0 min-w-0 shrink-0 flex-col overflow-hidden motion-safe:transition-[flex-basis] motion-safe:duration-200 motion-safe:ease-out " +
            (path === undefined
              ? "basis-full"
              : "basis-40 border-b @lg:basis-[min(30%,16rem)] @lg:border-r @lg:border-b-0")
          }
        >
          <div className="flex h-10 shrink-0 items-center border-b px-2">
            <InputGroup variant="ghost" className="h-7 min-w-0 flex-1">
              <InputGroupInput
                role="searchbox"
                aria-label="Search files"
                placeholder="Search files"
                size="sm"
                spellCheck={false}
                value={query}
                onChange={(event) => {
                  const value = event.target.value;
                  if (value.trim()) search.setValue(value);
                  else search.close();
                  setQuery(value);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && query && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.stopPropagation();
                    search.close();
                    setQuery("");
                  }
                }}
              />
            </InputGroup>
          </div>
          {search.value.trim() && !search.matchingPaths.length ? (
            <p role="status" className="p-3 text-xs text-muted-foreground">
              No matching files.
            </p>
          ) : (
            <FileTree
              model={model}
              aria-label={label}
              className="min-h-0 flex-1 overflow-hidden"
              style={pierreTreeStyle(resolvedTheme)}
              onPointerOver={titleClippedPierreTreeRow}
            />
          )}
        </div>
        <SourceTreeContext
          value={{
            open,
            toggle: () => setOpen((value) => !value),
            browse: onBrowse && !lockSelection ? browse : undefined,
          }}
        >
          {children}
        </SourceTreeContext>
      </div>
    </div>
  );
}

export function SourcePreview({
  file,
  root,
  location,
  notice,
  installedCopy,
  onReview,
  onEditing,
}: {
  file: InspectableFile;
  root?: string | undefined;
  notice?: string | undefined;
  installedCopy?: boolean;
  location?: SourceLocation | undefined;
  onEditing?: ((value: boolean) => void) | undefined;
  onReview?: ((text: string) => Promise<void>) | undefined;
}) {
  const [draft, setDraft] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const editing = draft !== undefined;
  const defaultWrap = useClientSettings((settings) => settings.wordWrap);
  const [wordWrap, setWordWrap] = useState(defaultWrap);

  const markdown = isMarkdownPreviewFile(file.path);
  const [rendered, setRendered] = useState(markdown);
  const [result, setResult] = useState<{ text: string } | { error: string }>();
  const load = "load" in file ? file.load : undefined;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- read only the selected file from the plugin checkout
  useEffect(() => {
    if (!load) return;
    let active = true;
    void load().then(
      (text) => {
        if (active) setResult({ text });
      },
      (error: unknown) => {
        if (active) setResult({ error: String(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [load]);
  const original =
    "contents" in file ? file.contents : result && "text" in result ? result.text : undefined;
  const contents = draft ?? original;
  const finish = () => {
    setDraft(undefined);
    setError(undefined);
    onEditing?.(false);
  };
  const save = async () => {
    if (!onReview || draft === undefined || original === undefined || saving) return;
    setSaving(true);
    try {
      await onReview(draft);
      finish();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex min-h-56 min-w-0 flex-1 flex-col">
      <SourceFileHeader
        path={file.path}
        root={root}
        location={editing && installedCopy ? undefined : location}
        installedCopy={!!installedCopy}
        notice={notice}
        contents={contents}
        image={"image" in file ? file.image.dataUrl : undefined}
        wordWrap={wordWrap}
        toggleWrap={() => setWordWrap((v) => !v)}
        rendered={rendered}
        togglePreview={
          markdown && original !== undefined && !editing ? () => setRendered((v) => !v) : undefined
        }
      >
        {(editing || onReview) &&
          contents !== undefined &&
          (editing ? (
            <>
              <Button size="xs" variant="outline" disabled={saving} onClick={finish}>
                Cancel
              </Button>
              <Button
                size="xs"
                disabled={!onReview || saving || draft === original}
                onClick={() => void save()}
              >
                {saving ? "Preparing review…" : "Review changes"}
              </Button>
            </>
          ) : (
            <FileSurfaceAction
              label={installedCopy ? "Edit installed copy" : "Edit source file"}
              onPress={() => {
                setRendered(false);
                setDraft(contents);
                onEditing?.(true);
              }}
            >
              <PencilIcon className="size-3.5" />
            </FileSurfaceAction>
          ))}
      </SourceFileHeader>
      {editing ? (
        <p className="select-text border-b px-3 py-1 text-xs text-muted-foreground break-all">
          {installedCopy ? (
            <>
              Editing{" "}
              <code>
                {root}/{file.path}
              </code>{" "}
              on this device. Applying changes updates only the installed copy.
            </>
          ) : (
            <>
              Editing <code>{location?.absolutePath ?? file.path}</code>
            </>
          )}
        </p>
      ) : null}
      {error && (
        <p role="alert" className="px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {"image" in file ? (
        <div className="grid min-h-0 flex-1 place-items-center overflow-auto scrollbar-gutter-both p-4">
          <img
            src={file.image.dataUrl}
            alt={file.path}
            className="max-h-full max-w-full object-contain"
          />
        </div>
      ) : result && "error" in result ? (
        <p role="alert" className="p-4 text-sm text-destructive wrap-anywhere">
          {result.error}
        </p>
      ) : contents === undefined ? (
        <Spinner className="m-auto size-4" />
      ) : rendered ? (
        <div className="min-h-0 flex-1 overflow-auto p-4">
          <SourceMarkdown text={contents} />
        </div>
      ) : (
        <div inert={saving} className="flex min-h-0 flex-1 flex-col">
          <Suspense fallback={<Spinner className="m-auto size-4" />}>
            <SourceCodeFile
              onChange={editing ? setDraft : undefined}
              path={file.path}
              contents={contents}
              wordWrap={wordWrap}
            />
          </Suspense>
        </div>
      )}
    </div>
  );
}
