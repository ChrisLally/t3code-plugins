import type { ReactNode } from "react";
import {
  NAVIGATION_ENTRY_LABELS,
  OPTIONAL_NAVIGATION_ENTRIES,
} from "@t3tools/client-runtime/navigation-entries";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { ChartNoAxesColumnIcon, ChevronDownIcon } from "lucide-react";
import { useHiddenNavigationEntries } from "../../hooks/useHiddenNavigationEntries";
import { IssueGlyph } from "../issue/issuePresentation";
import { PullRequestGlyph } from "../pullRequest/pullRequestIcons";
import { Button } from "../ui/button";
import { Menu, MenuCheckboxItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { SettingResetButton, SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";

const NAVIGATION_ENTRY_ICONS = {
  pullRequests: PullRequestGlyph.pullRequest,
  issues: IssueGlyph.issue,
  usage: ChartNoAxesColumnIcon,
} as const;

export function SidebarNavigationSettings(props: {
  additionalLabels?: readonly string[];
  resetLabel?: string;
  resetAvailable?: boolean;
  onReset?: () => void;
  children?: ReactNode;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const setting = useSearchableSetting();
  const [hidden, setHidden] = useHiddenNavigationEntries();
  const visible = OPTIONAL_NAVIGATION_ENTRIES.filter((entry) => !hidden.includes(entry));
  const labels = [
    ...visible.map((entry) => m(NAVIGATION_ENTRY_LABELS[entry])),
    ...(props.additionalLabels ?? []),
  ];
  const summary =
    labels.length > 0
      ? new Intl.ListFormat(locale, { type: "conjunction", style: "narrow" }).format(labels)
      : gt`None`;
  return (
    <SettingsRow
      {...setting("navigation-entries")}
      devicePreference
      description={
        <T>
          Choose which links appear in the sidebar. Settings always stays visible. Saved on this
          device.
        </T>
      }
      resetAction={
        hidden.length > 0 || props.resetAvailable ? (
          <SettingResetButton
            ariaLabel={props.resetLabel ?? gt`Show all navigation entries`}
            onClick={() => {
              setHidden([]);
              props.onReset?.();
            }}
          />
        ) : null
      }
      control={
        <Menu>
          <MenuTrigger
            render={
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-between sm:w-auto sm:max-w-80"
                aria-label={gt`Navigation entries: ${{ views: summary }}`}
              />
            }
          >
            <span className="truncate">{summary}</span>
            <ChevronDownIcon aria-hidden />
          </MenuTrigger>
          <MenuPopup align="end">
            <NavigationEntryItems />
            {props.children}
          </MenuPopup>
        </Menu>
      }
    />
  );
}

export function NavigationEntryItems() {
  const m = useMessages();
  const [hidden, setHidden] = useHiddenNavigationEntries();
  return (
    <>
      {OPTIONAL_NAVIGATION_ENTRIES.map((entry) => {
        const Icon = NAVIGATION_ENTRY_ICONS[entry];
        const label = m(NAVIGATION_ENTRY_LABELS[entry]);
        return (
          <MenuCheckboxItem
            key={entry}
            indicatorPlacement="end"
            checked={!hidden.includes(entry)}
            onCheckedChange={(checked) =>
              setHidden((current) =>
                checked ? current.filter((value) => value !== entry) : [...current, entry],
              )
            }
          >
            <span className="flex items-center gap-2">
              <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              <span>{label}</span>
            </span>
          </MenuCheckboxItem>
        );
      })}
    </>
  );
}
