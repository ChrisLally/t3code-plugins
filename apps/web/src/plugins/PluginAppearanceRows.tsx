import { SettingResetButton, SettingsRow } from "~/components/settings/settingsLayout";
import { Switch } from "~/components/ui/switch";
import type { FrontendPlugin } from "./types";
import { usePlugins } from "./registry";
import { appearanceToggles, useAppearancePreferences } from "./appearance";

export function PluginAppearanceRows({ plugin }: { plugin?: FrontendPlugin }) {
  const plugins = usePlugins();
  const toggles = appearanceToggles(plugin ? [plugin] : plugins);
  const [values, setValues] = useAppearancePreferences();
  return (
    <>
      {toggles.map(({ id, title, description }) => {
        const checked = values[id] === true;
        const update = (enabled: boolean) =>
          setValues((current) => ({ ...current, [id]: enabled }));
        const control = <Switch aria-label={title} checked={checked} onCheckedChange={update} />;
        if (plugin) {
          return (
            <div key={id} className="flex items-center justify-between gap-4 text-sm">
              <div className="space-y-1">
                <p className="font-medium">{title}</p>
                <p className="text-xs text-muted-foreground">{description}</p>
              </div>
              {control}
            </div>
          );
        }
        return (
          <SettingsRow
            key={id}
            id={id}
            title={title}
            description={description}
            devicePreference
            resetAction={
              checked ? (
                <SettingResetButton ariaLabel={`Reset ${title}`} onClick={() => update(false)} />
              ) : null
            }
            control={control}
          />
        );
      })}
    </>
  );
}
