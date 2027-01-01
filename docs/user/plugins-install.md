---
seo:
  description: "Install plugins from GitHub, a connected environment, or a local folder. Review changes, enable or disable plugins, and manage updates."
---

# Install and manage plugins

Open **Settings → Plugins → Install plugin** and choose a source.

If a plugin needs a newer frontend, update it in **Settings → About** first. For a stored plugin from before the switch to views, choose **Install plugin** and review the updated copy with the same ID. You can replace it without uninstalling. Save any local code edits before replacing it.

Under **Settings → Plugins → your plugin → Settings → Views**, choose which views appear in the right panel menu and sidebar. A sidebar shortcut can open a panel tab even if it’s hidden from the menu. Removing both ways to open a tab closes it across chats. Right-click the sidebar row to hide a shortcut. It stays in the checklist so you can turn it back on. Choose **Manage plugin views…** to add other views. Restoring default navigation entries clears remembered shortcuts.

| Source           | What to select                                        |
| ---------------- | ----------------------------------------------------- |
| **Browse**       | A plugin from a [saved catalog](./plugins-catalog.md) |
| **GitHub**       | A public repository, folder or catalog URL            |
| **Local folder** | A plugin or catalog folder on this device             |
| **Environment**  | A folder on a connected environment                   |

Review the source, files and [permissions](./plugins-security.md). Choose **Install plugin** only if you trust the code. JavaScript plugins run with your Desktop frontend’s access, even when the source is remote.

## Update Plugin Manager

The **Built-in** badge identifies the copy included with the frontend. Plugin Manager is required and cannot be disabled or uninstalled. To update its interface, choose **Check for updates** beside its version, review the changes, then select **Trust and update** and **Reload to apply update**. Cancel to keep the current version. If an update needs a newer frontend, update in **Settings → About** first.

## Install from a connected environment

1. Choose **Environment** and select the environment holding the files.
2. Select a plugin from `~/.t3/plugins/` to review it. The folder belongs to the user running T3 on the selected environment. Choose **Refresh** to check again after adding files.
3. For a different location, paste the absolute path or choose **Browse folders**, then **Inspect folder**. Select the folder containing `plugin.json` or `marketplace.json`. You can also [save a catalog](./plugins-catalog.md) in **Browse**.

Discovery only lists plugins. It never installs or enables them. If the folder doesn't exist, you can still inspect another location.

The installed copy works after you disconnect. Reconnect to check for changes, or enable [development mode](./plugins-development.md#development-mode) while building a plugin.

## Enable or disable

Use the switch beside the plugin. Changes take effect immediately.

## Update or remove

Use the button beside the plugin’s switch.

- **Check for updates** reads the saved GitHub branch or environment folder.
- **Update from folder…** lets you select the local folder again.

Review the changes and choose **Apply update**. Disabled plugins stay off. If prompted, choose **Reload frontend**.

To remove a plugin, open its **Settings → Uninstall plugin** and confirm. The original files stay intact.

## Inspect or edit

Open **Overview → Installation details** to see the source and revision.

- **Source** lets you inspect files. The pencil edits the installed copy.
- **Customize with agent** prepares a task for editing the original environment folder. Rebuild and check for updates afterward.

[Missing an update, seeing a warning or having trouble opening a file?](./plugins-troubleshooting.md#plugin-problems)
