---
seo:
  description: "Install plugins from GitHub, a connected environment, or a local folder. Review changes, enable or disable plugins, and manage updates."
---

# Install and manage plugins

Open **Settings → Plugins → Install plugin** and choose a source.

| Source           | What to select                                        |
| ---------------- | ----------------------------------------------------- |
| **Browse**       | A plugin from a [saved catalog](./plugins-catalog.md) |
| **GitHub**       | A public repository, folder or catalog URL            |
| **Local folder** | A plugin or catalog folder on this device             |
| **Environment**  | A folder on a connected environment                   |

Review the source, files and [permissions](./plugins-security.md). Choose **Install plugin** only if you trust the code. JavaScript plugins run with your Desktop frontend’s access, even when the source is remote.

## Install from a connected environment

1. Choose **Environment** and select the environment holding the files.
2. Paste the absolute path or choose **Browse folders**. Select the folder containing `plugin.json` or `marketplace.json`.
3. Choose **Inspect source**. For a catalog, pick a plugin to review.

The installed copy works after you disconnect. Reconnect to check for changes, or enable [development mode](./plugins-development.md#development-mode) while building a plugin.

## Enable or disable

Use the switch beside the plugin. Changes take effect immediately.

## Update or remove

Use the button beside the plugin’s switch.

- **Check for updates** reads the saved GitHub branch or environment folder.
- **Update from folder…** lets you select the local folder again.

Review the changes and choose **Apply update**. Disabled plugins stay off. If prompted, save your work and choose **Reload frontend**.

To remove a plugin, open its **Settings → Uninstall plugin** and confirm. The original files stay intact.

## Inspect or edit

Open **Overview → Installation details** to see the source and revision.

- **Source** lets you inspect files. The pencil edits the installed copy.
- **Customize with agent** prepares a task for editing the original environment folder. Rebuild and check for updates afterward.

[Missing an update, seeing a warning or having trouble opening a file?](./plugins-troubleshooting.md#plugin-problems)
