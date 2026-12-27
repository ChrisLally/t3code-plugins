import { DialogDescription, DialogTitle } from "~/components/ui/dialog";
import type { ReactNode } from "react";

export function DialogSidebar({
  title,
  description,
  icon,
  children,
  footer,
}: {
  title: string;
  description: string;
  icon: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex shrink-0 flex-col overflow-y-auto bg-foreground/[0.025] max-md:max-h-[36%] md:w-[220px] md:border-e">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
        {icon}
        <DialogTitle className="min-w-0">
          <span className="block truncate text-lg font-semibold">{title}</span>
        </DialogTitle>
      </div>
      <DialogDescription className="sr-only">{description}</DialogDescription>
      <div className="flex-1 py-3 max-md:shrink-0 max-md:basis-auto md:min-h-0 md:overflow-y-auto">
        {children}
      </div>
      {footer}
    </div>
  );
}

export function DialogNavItem({
  active,
  icon,
  label,
  disabled,
  onSelect,
}: {
  active: boolean;
  icon: ReactNode;
  label: string;
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-current={active ? "page" : undefined}
      className="flex min-h-8 cursor-pointer items-center gap-3 rounded-lg px-3 text-start font-medium text-muted-foreground outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring aria-[current=page]:bg-foreground/[0.07] aria-[current=page]:text-info"
      onClick={onSelect}
    >
      <span className="shrink-0 [&>svg]:size-3.5">{icon}</span>
      {label}
    </button>
  );
}
