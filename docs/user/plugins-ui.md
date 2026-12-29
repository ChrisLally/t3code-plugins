# Plugin UI and theme reference

Plugins inherit T3 Code’s active theme automatically, including light mode, dark mode and custom themes. JavaScript plugins can also import supported UI components directly from the running host instead of bundling their own UI library.

## Theme tokens

Use CSS custom properties so your plugin matches the active theme without hardcoding colors.

### Semantic CSS variables (JavaScript plugins)

JavaScript plugins run inside the host document and can read any of these semantic tokens with `var(--token)`.

| Category            | Variables                                                                                                                                                                                                                     | Use for                                                |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Canvas and surfaces | `--background`, `--foreground`, `--card`, `--card-foreground`, `--popover`, `--popover-foreground`, `--surface-raised`                                                                                                        | Page backgrounds, cards, panels and popovers           |
| Chrome and sidebar  | `--sidebar`, `--sidebar-foreground`, `--sidebar-muted-foreground`, `--sidebar-border`, `--toolbar-background`, `--toolbar-foreground`, `--toolbar-border`                                                                     | Navigation rails, headers and toolbars                 |
| Brand and secondary | `--primary`, `--primary-foreground`, `--secondary`, `--secondary-foreground`                                                                                                                                                  | Primary actions and subtle secondary fills             |
| Muted and hover     | `--muted`, `--muted-foreground`, `--accent`, `--accent-foreground`, `--placeholder`                                                                                                                                           | Quiet backgrounds, secondary copy and hover fills      |
| Borders and focus   | `--border`, `--input`, `--ring`, `--radius`                                                                                                                                                                                   | Dividers, field borders, focus rings and corner radius |
| Status              | `--destructive`, `--destructive-foreground`, `--error`, `--error-foreground`, `--error-surface`, `--warning`, `--warning-foreground`, `--warning-surface`, `--success`, `--success-foreground`, `--info`, `--info-foreground` | Validation, warnings, banners and status badges        |
| Code                | `--code-background`, `--code-foreground`                                                                                                                                                                                      | Inline code and code blocks                            |

### Sandboxed HTML plugin tokens

Sandboxed [HTML plugins](./plugins-html.md) receive a smaller color subset from the host whenever the theme changes, plus `document.documentElement.dataset.theme` (`"light"` or `"dark"`):

`--background`, `--foreground`, `--muted`, `--muted-foreground`, `--border`, `--primary`, `--primary-foreground`, `--accent`, `--destructive`

### Scoping plugin styles

Keep custom styles scoped to your plugin. If you bundle Tailwind CSS in a JavaScript plugin, place its generated utilities inside a named sub-layer (for example `@layer utilities.my-plugin`) instead of `@layer utilities`. A second top-level `@layer utilities` block can override the host’s responsive layout rules.

## Supported UI components

Set `"hostModules": true` inside `extensions["com.christopherlally.t3code-plugins"]` in `plugin.json` to use host UI components. Every module below is resolved from `globalThis.__t3PluginHost` at runtime.

Only the `~/components/ui/*` modules listed here are supported UI imports. Other modules in `apps/web/vite/pluginRuntime.ts` (such as stores, settings panels and Effect modules) are build-specific and may change with upstream T3 Code updates.

### Actions and indicators

| Module                         | Exports                                    | Key props / usage                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------ | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `~/components/ui/button`       | `Button`, `InlineButton`                   | `variant`: `"default"` \| `"outline"` \| `"secondary"` \| `"ghost"` \| `"ghost-muted"` \| `"destructive"` \| `"destructive-outline"` \| `"ghost-destructive"` \| `"warning-outline"` \| `"link"`. `size`: `"default"` \| `"sm"` \| `"xs"` \| `"compact"` \| `"lg"` \| `"icon"` \| `"icon-sm"` \| `"icon-xs"`. Example: `<Button variant="outline" size="sm">Refresh</Button>` |
| `~/components/ui/badge`        | `Badge`                                    | `variant`: `"default"` \| `"secondary"` \| `"outline"` \| `"info"` \| `"success"` \| `"warning"` \| `"error"` \| `"destructive"`. `size`: `"default"` \| `"sm"` \| `"lg"` \| `"control"`. Example: `<Badge variant="secondary">Ready</Badge>`                                                                                                                                 |
| `~/components/ui/spinner`      | `Spinner`                                  | `size`: `"xs"` \| `"sm"` \| `"md"` \| `"lg"`. `tone`: `"current"` \| `"muted"`. Example: `<Spinner size="sm" tone="muted" />`                                                                                                                                                                                                                                                 |
| `~/components/ui/refresh-icon` | `RefreshIcon`                              | `refreshing?: boolean`, `size?: "xs" \| "sm" \| "md" \| "lg"`. Example: `<RefreshIcon refreshing={loading} size="sm" />`                                                                                                                                                                                                                                                      |
| `~/components/ui/skeleton`     | `Skeleton`                                 | `shape`: `"block"` \| `"card"` \| `"pill"`. Example: `<Skeleton className="h-4 w-32" />`                                                                                                                                                                                                                                                                                      |
| `~/components/ui/toggle-group` | `Toggle`, `ToggleGroup`, `ToggleGroupItem` | `variant`: `"segmented"` \| `"default"` \| `"outline"` \| `"ghost"` \| `"pill"`. `size`: `"default"` \| `"sm"` \| `"xs"` \| `"compact"` \| `"segmented"` \| `"lg"`. Example: `<ToggleGroup value={[view]} onValueChange={setView}><ToggleGroupItem value="list">List</ToggleGroupItem></ToggleGroup>`                                                                         |

### Form controls

| Module                        | Exports                                                                                                                | Key props / usage                                                                                                                                                                                                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `~/components/ui/input`       | `Input`                                                                                                                | `size`: `"default"` \| `"sm"` \| `"compact"` \| `"lg"`. `font`: `"default"` \| `"mono"`. Example: `<Input size="sm" placeholder="Filter…" value={query} onChange={...} />`                                                                                                                      |
| `~/components/ui/input-group` | `InputGroup`, `InputGroupAddon`, `InputGroupInput`                                                                     | Pairs leading or trailing addons with an input (`align`: `"inline-start"` \| `"inline-end"`). Example: `<InputGroup><InputGroupAddon>https://</InputGroupAddon><InputGroupInput /></InputGroup>`                                                                                                |
| `~/components/ui/textarea`    | `Textarea`                                                                                                             | `size`: `"default"` \| `"sm"` \| `"lg"`, `rows?: number`. Example: `<Textarea rows={4} value={notes} onChange={...} />`                                                                                                                                                                         |
| `~/components/ui/label`       | `Label`                                                                                                                | Styled `<label>` with `htmlFor`. Example: `<Label htmlFor="api-url">Endpoint</Label>`                                                                                                                                                                                                           |
| `~/components/ui/checkbox`    | `Checkbox`                                                                                                             | Base UI checkbox (`checked`, `onCheckedChange`, `disabled`). Example: `<Checkbox checked={enabled} onCheckedChange={setEnabled} />`                                                                                                                                                             |
| `~/components/ui/switch`      | `Switch`                                                                                                               | `size`: `"default"` \| `"sm"`, `checked`, `onCheckedChange`. Example: `<Switch size="sm" checked={autoSync} onCheckedChange={setAutoSync} />`                                                                                                                                                   |
| `~/components/ui/radio-group` | `RadioGroup`                                                                                                           | Base UI radio group (`value`, `onValueChange`). Example: `<RadioGroup value={mode} onValueChange={setMode}>…</RadioGroup>`                                                                                                                                                                      |
| `~/components/ui/select`      | `Select`, `SelectButton`, `SelectContent`, `SelectItem`, `SelectPopup`, `SelectTrigger`, `SelectValue`                 | Dropdown select (`value`, `onValueChange`). Example: `<Select value={v} onValueChange={setV}><SelectTrigger><SelectValue /></SelectTrigger><SelectPopup><SelectItem value="a">A</SelectItem></SelectPopup></Select>`                                                                            |
| `~/components/ui/combobox`    | `Combobox`, `ComboboxEmpty`, `ComboboxItem`, `ComboboxList`, `ComboboxPopup`, `ComboboxSearchInput`, `ComboboxTrigger` | Searchable picker built on Base UI Combobox. Example: `<Combobox items={items} value={v} onValueChange={setV}><ComboboxTrigger>Pick…</ComboboxTrigger><ComboboxPopup><ComboboxSearchInput /><ComboboxList>…</ComboboxList><ComboboxEmpty>No matches</ComboboxEmpty></ComboboxPopup></Combobox>` |

### Overlays, menus and navigation

| Module                           | Exports                                                                                                                                       | Key props / usage                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `~/components/ui/menu`           | `Menu`, `MenuGroup`, `MenuGroupLabel`, `MenuItem`, `MenuPopup`, `MenuSeparator`, `MenuSub`, `MenuSubPopup`, `MenuTrigger`                     | Context and dropdown menus (`MenuItem` supports `variant`: `"default"` \| `"destructive"` \| `"ghost"`). Example: `<Menu><MenuTrigger render={<Button size="sm" variant="outline" />}>Actions</MenuTrigger><MenuPopup><MenuItem onClick={onRun}>Run</MenuItem></MenuPopup></Menu>`                                                                                                                                                                                                              |
| `~/components/ui/dialog`         | `Dialog`, `DialogClose`, `DialogDescription`, `DialogFooter`, `DialogHeader`, `DialogPanel`, `DialogPopup`, `DialogTitle`                     | Modal dialog (`open`, `onOpenChange`). Example: `<Dialog open={open} onOpenChange={setOpen}><DialogPopup><DialogHeader><DialogTitle>Details</DialogTitle></DialogHeader><DialogPanel>…</DialogPanel><DialogFooter><DialogClose render={<Button variant="outline" />}>Close</Button></DialogFooter></DialogPopup></Dialog>`                                                                                                                                                                      |
| `~/components/ui/alert-dialog`   | `AlertDialog`, `AlertDialogClose`, `AlertDialogDescription`, `AlertDialogFooter`, `AlertDialogHeader`, `AlertDialogPopup`, `AlertDialogTitle` | Confirmation modal (`open`, `onOpenChange`). Example: `<AlertDialog open={open} onOpenChange={setOpen}><AlertDialogPopup><AlertDialogHeader><AlertDialogTitle>Delete item?</AlertDialogTitle><AlertDialogDescription>This cannot be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogClose render={<Button variant="outline" />}>Cancel</AlertDialogClose><Button variant="destructive">Delete</Button></AlertDialogFooter></AlertDialogPopup></AlertDialog>` |
| `~/components/ui/tooltip`        | `Tooltip`, `TooltipPopup`, `TooltipTrigger`                                                                                                   | Hover and focus tooltips (`side`: `"top"` \| `"bottom"` \| `"left"` \| `"right"`, `variant`: `"default"` \| `"glass"` \| `"code"` \| `"path"`). Example: `<Tooltip><TooltipTrigger render={<Button size="icon-sm" variant="ghost" />}>?</TooltipTrigger><TooltipPopup>Help</TooltipPopup></Tooltip>`                                                                                                                                                                                            |
| `~/components/ui/shared-tooltip` | `SharedTooltipTrigger`                                                                                                                        | Uses the host’s shared tooltip provider when available (`render`, `label`, `side`). Example: `<SharedTooltipTrigger label="Copy path" render={<Button size="icon-sm" variant="ghost" />} />`                                                                                                                                                                                                                                                                                                    |
| `~/components/ui/toast`          | `toastManager`, `stackedThreadToast`                                                                                                          | Imperative notifications. Example: `toastManager.add({ type: "success", title: "Saved" })`                                                                                                                                                                                                                                                                                                                                                                                                      |
| `~/components/ui/sidebar`        | `SidebarMenu`, `SidebarMenuButton`, `SidebarMenuItem`                                                                                         | Items styled for `contribute.sidebarFooter`. Example: `<SidebarMenu><SidebarMenuItem><SidebarMenuButton onClick={onOpen}>Workspace</SidebarMenuButton></SidebarMenuItem></SidebarMenu>`                                                                                                                                                                                                                                                                                                         |

## TypeScript and Vite setup

Install `t3code-plugins-sdk` as a dev dependency to get the shared Vite plugin and TypeScript definitions for `~/components/ui/*` and the plugin API without cloning the frontend repository.

```sh
pnpm add -D t3code-plugins-sdk
```

In `vite.config.ts`:

```ts
import { defineConfig } from "vite";
import { t3Plugin } from "t3code-plugins-sdk/vite";

export default defineConfig({
  plugins: [t3Plugin({ entry: "src/entry.tsx" })],
});
```

During a production build, `t3Plugin()` rewrites `react`, `react/jsx-runtime` and supported `~/components/ui/*` imports to `globalThis.__t3PluginHost`, bundles your plugin into a self-contained `com.christopherlally.t3code-plugins/index.js` with `export default function activate(context)` and checks the 2 MiB install size limit.

For TypeScript autocomplete and type checking, add the host types to `tsconfig.json` (or `src/env.d.ts`):

```ts
/// <reference types="t3code-plugins-sdk/host" />
```

Import plugin API types such as `FrontendPlugin` and `PluginSurfaceProps` from `"t3code-plugins-sdk/types"`.

For local iteration, [preview a React surface in T3 Browser](./plugins-development.md#preview-a-react-surface-in-t3-browser).
