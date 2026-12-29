// Ambient module declarations for supported host UI imports exposed via globalThis.__t3PluginHost.
// Reference with: /// <reference types="t3code-plugins-sdk/host" />

declare var __t3PluginHost: Record<string, Record<string, unknown>> | undefined;

declare module "~/components/ui/alert-dialog" {
  import type * as React from "react";

  export interface AlertDialogProps {
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    children?: React.ReactNode;
  }
  export function AlertDialog(props: AlertDialogProps): React.ReactElement | null;
  export function AlertDialogPopup(
    props: React.ComponentProps<"div"> & {
      bottomStickOnMobile?: boolean;
      portalContainer?: HTMLElement | null;
    },
  ): React.ReactElement;
  export function AlertDialogHeader(props: React.ComponentProps<"div">): React.ReactElement;
  export function AlertDialogFooter(
    props: React.ComponentProps<"div"> & { variant?: "default" | "bare" },
  ): React.ReactElement;
  export function AlertDialogTitle(props: React.ComponentProps<"h2">): React.ReactElement;
  export function AlertDialogDescription(props: React.ComponentProps<"p">): React.ReactElement;
  export function AlertDialogClose(
    props: React.ComponentProps<"button"> & { render?: React.ReactElement },
  ): React.ReactElement;
}

declare module "~/components/ui/badge" {
  import type * as React from "react";

  export type BadgeVariant =
    | "default"
    | "destructive"
    | "error"
    | "info"
    | "outline"
    | "secondary"
    | "success"
    | "warning"
    | "label";
  export type BadgeSize = "control" | "default" | "lg" | "sm";
  export interface BadgeProps extends React.ComponentProps<"span"> {
    variant?: BadgeVariant;
    size?: BadgeSize;
    render?: React.ReactElement;
  }
  export function Badge(props: BadgeProps): React.ReactElement;
}

declare module "~/components/ui/button" {
  import type * as React from "react";

  export type ButtonVariant =
    | "default"
    | "destructive"
    | "destructive-outline"
    | "ghost"
    | "ghost-muted"
    | "ghost-destructive"
    | "ghost-warning"
    | "glass"
    | "link"
    | "media-action"
    | "media-close"
    | "media-navigation"
    | "outline"
    | "overlay"
    | "secondary"
    | "warning-outline";
  export type ButtonSize =
    | "compact"
    | "default"
    | "icon"
    | "icon-pill"
    | "icon-lg"
    | "icon-micro"
    | "icon-tiny"
    | "icon-sm"
    | "icon-sm-pill"
    | "icon-xl"
    | "icon-xs"
    | "icon-xs-pill"
    | "lg"
    | "micro"
    | "multiline"
    | "sm"
    | "sm-touch"
    | "sm-pill"
    | "sm-multiline"
    | "touch"
    | "xl"
    | "xs"
    | "xs-multiline"
    | "xs-pill";
  export interface ButtonProps extends React.ComponentProps<"button"> {
    variant?: ButtonVariant;
    size?: ButtonSize;
    render?: React.ReactElement;
  }
  export function Button(props: ButtonProps): React.ReactElement;
  export interface InlineButtonProps extends React.ComponentProps<"button"> {
    tone?: "default" | "muted" | "destructive" | "picker";
    touchTarget?: "padded";
    render?: React.ReactElement;
  }
  export function InlineButton(props: InlineButtonProps): React.ReactElement;
}

declare module "~/components/ui/checkbox" {
  import type * as React from "react";

  export interface CheckboxProps extends Omit<React.ComponentProps<"button">, "onChange"> {
    checked?: boolean;
    defaultChecked?: boolean;
    indeterminate?: boolean;
    onCheckedChange?: (checked: boolean) => void;
  }
  export function Checkbox(props: CheckboxProps): React.ReactElement;
}

declare module "~/components/ui/combobox" {
  import type * as React from "react";

  export function Combobox<Value = unknown, Multiple extends boolean | undefined = false>(props: {
    items?: readonly Value[];
    value?: Multiple extends true ? Value[] : Value | null;
    defaultValue?: Multiple extends true ? Value[] : Value | null;
    onValueChange?: (value: Multiple extends true ? Value[] : Value | null) => void;
    inputValue?: string;
    onInputValueChange?: (value: string) => void;
    multiple?: Multiple;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    disabled?: boolean;
    children?: React.ReactNode;
  }): React.ReactElement | null;
  export function ComboboxTrigger(
    props: React.ComponentProps<"button"> & { render?: React.ReactElement },
  ): React.ReactElement;
  export function ComboboxPopup(
    props: React.ComponentProps<"div"> & {
      side?: "top" | "bottom" | "left" | "right";
      align?: "start" | "center" | "end";
      sideOffset?: number;
    },
  ): React.ReactElement;
  export function ComboboxSearchInput(
    props: Omit<React.ComponentProps<"input">, "size"> & {
      pending?: boolean;
      showTrigger?: boolean;
      showClear?: boolean;
      startAddon?: React.ReactNode;
      size?: "sm" | "default" | "lg";
    },
  ): React.ReactElement;
  export function ComboboxList(
    props: Omit<React.ComponentProps<"div">, "children"> & {
      scrollAreaClassName?: string;
      children?: React.ReactNode | ((item: never, index: number) => React.ReactNode);
    },
  ): React.ReactElement;
  export function ComboboxItem<Value = unknown>(
    props: Omit<React.ComponentProps<"div">, "value"> & {
      value: Value;
      disabled?: boolean;
      hideIndicator?: boolean;
      selectedFill?: boolean;
    },
  ): React.ReactElement;
  export function ComboboxEmpty(props: React.ComponentProps<"div">): React.ReactElement;
}

declare module "~/components/ui/dialog" {
  import type * as React from "react";

  export interface DialogProps {
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    children?: React.ReactNode;
  }
  export function Dialog(props: DialogProps): React.ReactElement | null;
  export function DialogPopup(
    props: React.ComponentProps<"div"> & {
      showCloseButton?: boolean;
      closeButtonSize?: "icon" | "icon-sm" | "icon-xs";
      bottomStickOnMobile?: boolean;
      variant?: "default" | "media";
      portalContainer?: HTMLElement | null;
    },
  ): React.ReactElement;
  export function DialogHeader(props: React.ComponentProps<"div">): React.ReactElement;
  export function DialogPanel(
    props: React.ComponentProps<"div"> & { scrollFade?: boolean },
  ): React.ReactElement;
  export function DialogFooter(
    props: React.ComponentProps<"div"> & { variant?: "default" | "bare" },
  ): React.ReactElement;
  export function DialogTitle(props: React.ComponentProps<"h2">): React.ReactElement;
  export function DialogDescription(props: React.ComponentProps<"p">): React.ReactElement;
  export function DialogClose(
    props: React.ComponentProps<"button"> & { render?: React.ReactElement },
  ): React.ReactElement;
}

declare module "~/components/ui/input" {
  import type * as React from "react";

  export interface InputProps extends Omit<React.ComponentProps<"input">, "size"> {
    size?: "sm" | "compact" | "default" | "lg" | number;
    font?: "default" | "mono";
    unstyled?: boolean;
    nativeInput?: boolean;
  }
  export function Input(props: InputProps): React.ReactElement;
}

declare module "~/components/ui/input-group" {
  import type * as React from "react";
  import type { InputProps } from "~/components/ui/input";

  export function InputGroup(
    props: React.ComponentProps<"div"> & {
      variant?: "default" | "ghost";
      size?: "sm" | "default" | "lg";
    },
  ): React.ReactElement;
  export function InputGroupAddon(
    props: React.ComponentProps<"div"> & {
      align?: "inline-start" | "inline-end" | "block-start" | "block-end";
      inset?: boolean;
    },
  ): React.ReactElement;
  export function InputGroupInput(props: InputProps): React.ReactElement;
}

declare module "~/components/ui/label" {
  import type * as React from "react";

  export function Label(
    props: React.ComponentProps<"label"> & { render?: React.ReactElement },
  ): React.ReactElement;
}

declare module "~/components/ui/menu" {
  import type * as React from "react";

  export function Menu(props: {
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    modal?: boolean;
    children?: React.ReactNode;
  }): React.ReactElement | null;
  export function MenuTrigger(
    props: React.ComponentProps<"button"> & { render?: React.ReactElement },
  ): React.ReactElement;
  export function MenuPopup(
    props: React.ComponentProps<"div"> & {
      side?: "top" | "bottom" | "left" | "right";
      align?: "start" | "center" | "end";
      sideOffset?: number;
      alignOffset?: number;
    },
  ): React.ReactElement;
  export function MenuGroup(props: React.ComponentProps<"div">): React.ReactElement;
  export function MenuGroupLabel(props: React.ComponentProps<"div">): React.ReactElement;
  export function MenuItem(
    props: React.ComponentProps<"div"> & {
      inset?: boolean;
      density?: "default" | "touch";
      variant?: "default" | "destructive" | "ghost";
      disabled?: boolean;
      closeOnClick?: boolean;
    },
  ): React.ReactElement;
  export function MenuSeparator(props: React.ComponentProps<"div">): React.ReactElement;
  export function MenuSub(props: {
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    children?: React.ReactNode;
  }): React.ReactElement | null;
  export function MenuSubPopup(
    props: React.ComponentProps<"div"> & {
      sideOffset?: number;
      alignOffset?: number;
    },
  ): React.ReactElement;
}

declare module "~/components/ui/radio-group" {
  import type * as React from "react";

  export function RadioGroup(
    props: Omit<React.ComponentProps<"div">, "defaultValue"> & {
      value?: unknown;
      defaultValue?: unknown;
      onValueChange?: (value: unknown) => void;
      disabled?: boolean;
      name?: string;
    },
  ): React.ReactElement;
}

declare module "~/components/ui/refresh-icon" {
  import type * as React from "react";

  export function RefreshIcon(
    props: React.SVGProps<SVGSVGElement> & {
      refreshing?: boolean;
      size?: "xs" | "sm" | "md" | "lg";
    },
  ): React.ReactElement;
}

declare module "~/components/ui/select" {
  import type * as React from "react";

  export function Select<Value = string, Multiple extends boolean | undefined = false>(props: {
    value?: Multiple extends true ? Value[] : Value | null;
    defaultValue?: Multiple extends true ? Value[] : Value | null;
    onValueChange?: (value: Multiple extends true ? Value[] : Value | null) => void;
    multiple?: Multiple;
    disabled?: boolean;
    name?: string;
    children?: React.ReactNode;
  }): React.ReactElement | null;
  export function SelectTrigger(
    props: React.ComponentProps<"button"> & {
      variant?: "default" | "ghost";
      size?: "compact" | "default" | "sm" | "lg";
      icon?: React.ReactNode;
    },
  ): React.ReactElement;
  export function SelectButton(
    props: React.ComponentProps<"button"> & {
      size?: "compact" | "default" | "sm" | "lg";
    },
  ): React.ReactElement;
  export function SelectValue(
    props: Omit<React.ComponentProps<"span">, "children"> & {
      placeholder?: React.ReactNode;
      children?: React.ReactNode | ((value: unknown) => React.ReactNode);
    },
  ): React.ReactElement;
  export function SelectPopup(
    props: React.ComponentProps<"div"> & {
      side?: "top" | "bottom" | "left" | "right";
      align?: "start" | "center" | "end";
      sideOffset?: number;
      alignItemWithTrigger?: boolean;
    },
  ): React.ReactElement;
  export const SelectContent: typeof SelectPopup;
  export function SelectItem<Value = string>(
    props: Omit<React.ComponentProps<"div">, "value"> & {
      value: Value;
      disabled?: boolean;
      hideIndicator?: boolean;
    },
  ): React.ReactElement;
}

declare module "~/components/ui/shared-tooltip" {
  import type * as React from "react";

  export function SharedTooltipTrigger(props: {
    render: React.ReactElement;
    children?: React.ReactNode;
    label: React.ReactNode;
    side?: "top" | "bottom" | "left" | "right";
    align?: "start" | "center" | "end";
    sideOffset?: number;
    holdPositionOnExit?: boolean;
    variant?: "default" | "glass" | "code" | "path";
    className?: string;
    selectable?: boolean;
    disabled?: boolean | undefined;
  }): React.ReactElement;
}

declare module "~/components/ui/sidebar" {
  import type * as React from "react";

  export function SidebarMenu(props: React.ComponentProps<"ul">): React.ReactElement;
  export function SidebarMenuItem(props: React.ComponentProps<"li">): React.ReactElement;
  export function SidebarMenuButton(
    props: React.ComponentProps<"button"> & {
      isActive?: boolean;
      variant?: "default" | "outline";
      size?: "default" | "sm" | "lg";
      tooltip?: string | React.ReactNode;
      render?: React.ReactElement;
    },
  ): React.ReactElement;
}

declare module "~/components/ui/skeleton" {
  import type * as React from "react";

  export function Skeleton(
    props: React.ComponentProps<"div"> & {
      shape?: "block" | "card" | "pill";
    },
  ): React.ReactElement;
}

declare module "~/components/ui/spinner" {
  import type * as React from "react";

  export function Spinner(
    props: React.SVGProps<SVGSVGElement> & {
      size?: "xs" | "sm" | "md" | "lg";
      tone?: "current" | "muted";
    },
  ): React.ReactElement;
}

declare module "~/components/ui/switch" {
  import type * as React from "react";

  export interface SwitchProps extends Omit<React.ComponentProps<"button">, "onChange"> {
    checked?: boolean;
    defaultChecked?: boolean;
    onCheckedChange?: (checked: boolean) => void;
    size?: "default" | "sm";
    mixed?: boolean;
  }
  export function Switch(props: SwitchProps): React.ReactElement;
}

declare module "~/components/ui/textarea" {
  import type * as React from "react";

  export interface TextareaProps extends React.ComponentProps<"textarea"> {
    size?: "sm" | "default" | "lg" | number;
    unstyled?: boolean;
  }
  export function Textarea(props: TextareaProps): React.ReactElement;
}

declare module "~/components/ui/toast" {
  import type * as React from "react";

  export type ToastType = "error" | "warning" | "success" | "info" | "loading";
  export interface ToastOptions {
    type?: ToastType;
    title?: React.ReactNode;
    description?: React.ReactNode;
    timeout?: number;
    priority?: "low" | "high";
    actionProps?: React.ComponentPropsWithoutRef<"button">;
    data?: Record<string, unknown>;
  }
  export interface ToastManager {
    add: (options: ToastOptions) => string;
    close: (id?: string) => void;
    update: (id: string, options: ToastOptions) => void;
  }
  export const toastManager: ToastManager;
  export function stackedThreadToast(
    options: ToastOptions & {
      type: ToastType;
      title: React.ReactNode;
      actionVariant?:
        | "default"
        | "destructive"
        | "destructive-outline"
        | "ghost"
        | "link"
        | "outline"
        | "secondary";
    },
  ): ToastOptions;
}

declare module "~/components/ui/toggle-group" {
  import type * as React from "react";

  export type ToggleVariant = "default" | "pill" | "ghost" | "outline" | "segmented";
  export type ToggleSize = "compact" | "default" | "lg" | "segmented" | "sm" | "xs";
  export function ToggleGroup(
    props: React.ComponentProps<"div"> & {
      value?: readonly string[];
      defaultValue?: readonly string[];
      onValueChange?: (value: string[]) => void;
      multiple?: boolean;
      disabled?: boolean;
      orientation?: "horizontal" | "vertical";
      variant?: ToggleVariant;
      size?: ToggleSize;
    },
  ): React.ReactElement;
  export function Toggle(
    props: React.ComponentProps<"button"> & {
      value?: string;
      pressed?: boolean;
      defaultPressed?: boolean;
      onPressedChange?: (pressed: boolean) => void;
      variant?: ToggleVariant;
      size?: ToggleSize;
    },
  ): React.ReactElement;
  export const ToggleGroupItem: typeof Toggle;
}

declare module "~/components/ui/tooltip" {
  import type * as React from "react";

  export type TooltipVariant = "default" | "glass" | "code" | "path";
  export function Tooltip(props: {
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    disabled?: boolean;
    children?: React.ReactNode;
  }): React.ReactElement | null;
  export function TooltipTrigger(
    props: React.ComponentProps<"button"> & { render?: React.ReactElement },
  ): React.ReactElement;
  export function TooltipPopup(
    props: React.ComponentProps<"div"> & {
      side?: "top" | "bottom" | "left" | "right";
      align?: "start" | "center" | "end";
      sideOffset?: number;
      variant?: TooltipVariant;
      instantPosition?: boolean;
      describesTrigger?: boolean;
    },
  ): React.ReactElement;
}
