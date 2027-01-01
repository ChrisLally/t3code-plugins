import type { ReactNode } from "react";
import { cn } from "~/lib/utils";

// Mobile collapse unmounts T3's expanded controls. Keep the same action subtree so
// an open portal and its callbacks survive the focus change that triggered collapse.
export function ComposerFooter({
  collapsed,
  attachButton,
  extraActions,
  className,
  children,
}: {
  collapsed: boolean;
  attachButton: ReactNode;
  extraActions: ReactNode;
  className: string;
  children: ReactNode;
}) {
  return (
    <div
      data-chat-composer-footer={collapsed ? undefined : "true"}
      className={
        collapsed
          ? "hidden"
          : cn("flex min-w-0 flex-nowrap items-center overflow-visible px-2 pb-2", className)
      }
    >
      {!collapsed && attachButton ? <div className="me-2">{attachButton}</div> : null}
      {extraActions}
      {!collapsed && children}
    </div>
  );
}
