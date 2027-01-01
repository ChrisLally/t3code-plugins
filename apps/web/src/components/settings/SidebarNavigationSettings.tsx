import {
  NAVIGATION_ENTRY_LABELS,
  OPTIONAL_NAVIGATION_ENTRIES,
} from "@t3tools/client-runtime/navigation-entries";
import { T, useGT, useLocale, useMessages } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { useHiddenNavigationEntries } from "../../hooks/useHiddenNavigationEntries";
import { NavigationEntryItems } from "~/plugins/SidebarEntriesMenu";
import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuTrigger } from "../ui/menu";
import { SettingResetButton, SettingsRow } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { useSidebarActions } from "~/plugins/sidebarActions";

export function SidebarNavigationSettings() {
  const gt = useGT();
  const m = useMessages();
  const locale = useLocale();
  const setting = useSearchableSetting();
  const [hidden, setHidden] = useHiddenNavigationEntries();
  const visible = OPTIONAL_NAVIGATION_ENTRIES.filter((entry) => !hidden.includes(entry));
  const pluginActions = useSidebarActions();
  const labels = [
    ...visible.map((entry) => m(NAVIGATION_ENTRY_LABELS[entry])),
    ...pluginActions.visible.map(({ action }) => action.label),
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
        hidden.length > 0 || pluginActions.visible.length < pluginActions.actions.length ? (
          <SettingResetButton
            ariaLabel={gt`Show all navigation entries`}
            onClick={() => {
              setHidden([]);
              pluginActions.showAll();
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
          </MenuPopup>
        </Menu>
      }
    />
  );
}
