---
seo:
  description: "Install plugins from GitHub, a connected environment, or a local folder. Review changes, enable or disable plugins, and manage updates."
---

# Install and manage plugins

Open **Settings → Plugins → Install plugin** and choose a source.

If a plugin needs a newer frontend, update it in **Settings → About** first. For a stored plugin from before the switch to views, choose **Install plugin** and review the updated copy with the same ID. You can replace it without uninstalling. Save any local code edits before replacing it.

| Source           | What to select                                        |
| ---------------- | ----------------------------------------------------- |
| **Browse**       | A plugin from a [saved catalog](./plugins-catalog.md) |
| **GitHub**       | A public repository, folder or catalog URL            |
| **Local folder** | A plugin or catalog folder on this device             |
| **Environment**  | A folder on a connected environment                   |

Review the source, files and [permissions](./plugins-security.md). Choose **Install plugin** only if you trust the code. JavaScript plugins run with your Desktop frontend’s access, even when the source is remote.

## Choose where views open

Open **Settings → Plugins → your plugin → Settings → Views**.

- **Left sidebar** adds a shortcut button. If the view supports both locations, use **Sidebar opens** to choose **Right panel** or **Dialog**.
- **Right panel** adds the view to the right panel’s **+** menu.

A shortcut can open a tab even when the view is hidden from the **+** menu. Removing the last way to open a tab closes it across chats. This also happens if you change the only shortcut from **Right panel** to **Dialog**.

Right-click the sidebar row to hide a shortcut. It stays in the checklist so you can turn it back on. Choose **Manage plugin views…** to add other views.

To hide or show views in the **+** menu, right-click any plugin view there. **Closes its tabs** marks a view whose open tabs will close in every chat if you hide it. If you hide every plugin view, turn one back on in its plugin’s settings.

### Change an icon

Click the icon beside a view’s name. Choose an icon, emoji or monogram, upload an image, or use another icon from the plugin. **Reset to default** brings back the plugin’s own icon.

### Change the order

Drag a plugin shortcut in the sidebar, or right-click it and choose **Move to start**, **Move left** or **Move right**. With more than three shortcuts, the first two stay in the row and the rest go under **…**. Right-click one there to bring it forward. The **+** menu follows the same order. T3’s own links stay first.

Your order is saved on this device. Resetting **Navigation entries** in **Settings → General** clears remembered shortcuts and their order.

## Change a plugin’s logo

Open **Settings → Plugins → your plugin** and click its logo. You can choose an icon, emoji or monogram, upload an image, or use one of the plugin’s view icons. **Reset to default** brings back the author’s logo.

Your logo shows in the installed list, on the plugin’s page and on views without their own icon. It’s saved on this device. Catalogs and reviews keep the author’s logo so you can recognize what you’re installing.

## Update Plugin Manager

Plugin Manager is the first row under **Settings → Plugins → Installed plugins**. It is always enabled. Its **Source** column says **Built-in** while it runs the copy included with the frontend. Open the row for details. Its **Settings** tab lets you [choose a default catalog](./plugins-catalog.md#choose-the-default-catalog) and [schedule update checks](#check-for-updates-automatically).

To update Plugin Manager, choose **Check for updates** above the list. If an update is found, choose **Review update** in its row to see the downloaded changes. Choose **Trust and update**, then **Reload to apply update**. Choose **Cancel** to keep the current version and return to the manager’s settings tabs.

If Plugin Manager requires a newer frontend, check **Settings → About → Frontend**. The frontend release may still be pending.

## Install from a connected environment

1. Choose **Environment** and select the environment holding the files.
2. Select a plugin from `~/.t3/plugins/` to review it. The folder belongs to the user running T3 on the selected environment. Choose **Refresh** to check again after adding files.
3. For a different location, paste the absolute path or choose **Browse folders**, then **Inspect folder**. Select the folder containing `plugin.json` or `marketplace.json`. You can also [save a catalog](./plugins-catalog.md) in **Browse**.

Discovery only lists plugins. It never installs or enables them. If the folder doesn't exist, you can still inspect another location.

The installed copy works after you disconnect. Reconnect to check for changes, or enable [development mode](./plugins-development.md#development-mode) while building a plugin.

## Enable or disable

Use the switch beside the plugin. Changes take effect immediately.

## Check for updates automatically

Open **Settings → Plugins → Plugin Manager → Settings** and turn on **Check for plugin updates automatically**. This is off by default. It checks Plugin Manager and installed plugins from GitHub or connected environments shortly after startup and then hourly. Disabled plugins are included. If a scheduled check fails, the frontend retries once after two minutes. Checks never install changes on their own.

Even with automatic checks off, you can use **Check for updates** above the installed plugins, the sidebar update button or Desktop’s **Check for updates** in **Settings → About** to check installed plugins. The separate **Frontend** button checks only the frontend. Open **Settings → Plugins** to see available updates and any failed checks.

Checks skip disconnected environments and plugins waiting for a reload. Local folders and copies edited on this device need [manual updates](#update-or-remove). [Development mode](./plugins-development.md#development-mode) has its own checks.

To find new plugins, open [Browse](./plugins-catalog.md). It reads your visible catalogs when you open the installer. The default catalog only controls the initial filter.

## Include a plugin in Update everything

For a trusted plugin installed from GitHub or a connected environment, open **Settings → Plugins → your plugin → Settings** and turn on **Include in Update everything**. This choice is separate from automatic checks. When you confirm **Update everything** in the sidebar, the listed plugins update without a separate review of each diff. [Consider the risks for JavaScript plugins](./plugins-security.md#before-you-install).

Opening the confirmation dialog uses the updates already found. It doesn’t start a plugin check or wait for one to finish. A Desktop update on its own keeps its usual download and restart buttons.

**Update available** marks an update that can be included. **Review update** means you need to review it separately. Plugin Manager always requires separate review. Changes to the source, ownership, format or declared access also require individual review. Applying one of these changes clears the opt-in. Turn it back on if you trust future updates under the new conditions.

If some plugins fail to update, the others are still attempted. You’ll see what succeeded and what failed before you decide whether to continue with the remaining updates. Canceling leaves the saved plugin updates in place.

## Update or remove

Choose **Review plugin updates** in the sidebar or open **Settings → Plugins**. Choose **Review update** or **Update available** in the **Status** column to inspect the changes already downloaded. Choose **Cancel** to return to the plugin’s details without applying the update.

To check one plugin, open it and use the button beside its switch.

- **Check for updates** reads the saved GitHub branch or environment folder.
- **Update from folder…** lets you select the local folder again.

Review the changes and choose **Apply update**. Disabled plugins stay off. If prompted, choose **Reload frontend**.

To remove a plugin, open its **Settings → Uninstall plugin** and confirm. The original files stay intact.

## Inspect or edit

Open **Overview → Installation details** to see the source and revision.

- **Source** lets you inspect files. The pencil edits the installed copy.
- **Customize with agent** starts a message for editing the original environment folder. Say what you want to change, check the environment and project, then open it as an unsent draft. If no T3 project contains that folder, the dialog offers to add one. Rebuild and check for updates afterward.

[Missing an update, seeing a warning or having trouble opening a file?](./plugins-troubleshooting.md#plugin-problems)
