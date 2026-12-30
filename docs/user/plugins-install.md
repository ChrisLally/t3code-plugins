# Install and manage plugins

Open **Settings → Plugins → Install plugin**. Use **Browse** to load the [plugin catalog](https://github.com/ChrisLally/t3code-plugin-catalog) from GitHub and browse saved catalogs, **Environment** to inspect a folder on a connected environment, **GitHub** to inspect a public repository, folder or catalog URL, or **Local folder** to pick a directory on this device.

Review the description, source, revision and requested access. If you trust the package, choose **Install plugin**. GitHub installs use the displayed commit. You can install from a folder on this device even if the server runs elsewhere.

**Upgrading from the previous manifest format?** Save any client-only edits before upgrading the frontend. Old packages need to be reinstalled from a source using the [current manifest](./plugins-api.md#package-files). Review the new revision before enabling it.

## Install from a connected environment

Use this when an agent built the plugin on another computer. The environment must be connected and allow file reads. You can install without registering a T3 project.

1. Choose **Install plugin → Environment** and select the environment that holds the files.
2. Paste an absolute folder path or choose **Browse folders**. Start with an empty path to browse from the home folder. Select the directory containing `plugin.json` and the `com.christopherlally.t3code-plugins/` folder, or a catalog containing `marketplace.json`.
3. Choose **Inspect source**. For a catalog, select an entry. Review the files and permissions before installing. JavaScript runs with the privileges of your Desktop frontend, even when the original files live elsewhere.

Desktop keeps the reviewed copy on this client. Disconnecting the source environment does not disable the plugin. Reconnect and choose **Check for updates** beside the plugin’s switch to review changes to the original. Uninstalling leaves those files intact. When developing your own plugin, you can opt into [development mode](./plugins-development.md#development-mode) for checks after agent runs, reconnects and window focus.

**Source** offers an external editor when the environment supports it and the selected file and manifest still match. The pencil edits the installed copy. To change the original with an agent, choose **Customize with agent**. Open the draft in a T3 project containing the folder on that environment, or copy the task to an agent there. After rebuilding the plugin, check for updates.

## Enable or disable

Use the switch beside the plugin. Enabling, disabling and uninstalling take effect immediately. If an update replaces JavaScript already loaded in this window, save unfinished work and choose **Reload frontend** when prompted. You can also pick up the update the next time you launch Desktop.

## Inspect or edit

The same Overview appears during installation, review and after installation. Expand **Installation details** at the bottom of an installed plugin’s Overview to check its source and revision. Use **Source** to search files by path and preview them without running the plugin. Use the pencil to edit an installed copy, then review and approve the changes. This leaves the original GitHub repository or folder untouched. The editor button opens the original file when a connected T3 environment can verify the source, manifest and selected text file.

## Update or remove

The client saves the reviewed copy and its update source in this browser or Desktop profile for this frontend installation. Clearing site data removes it.

In **Settings → Plugins**, use the button beside the plugin’s switch or open the plugin and use the same action in its header. **Refresh plugins** at the top of the page reloads the installed list without checking update sources.

- **Check for updates** reads the saved GitHub branch or connected environment folder.
- **Update from folder…** asks you to select the local plugin or catalog folder again.

GitHub checks follow the repository ID through renames. If ownership changes, review the old and new accounts before applying the next changed revision. A repository ID cannot tell you who controls an account or who has write access. A different repository at the old address cannot supply updates.

For a saved catalog, **Accept new owner** resumes browsing after a transfer. Each installed plugin still needs its own review. A transfer of the built-in community catalog requires a frontend update. Before upgrading from a build that saved only GitHub URLs, copy any local edits out of **Source**. Reinstall those GitHub plugins and reset and re-add older GitHub catalogs.

Review the changes and approve the revision before choosing **Apply update**. A plugin that is off stays off after an update. To remove the installed copy while keeping the original files, open the plugin’s **Settings** and choose **Uninstall plugin**. If a checkout already supplies the same ID, manage that plugin in the checkout.

If a warning appears beside an enabled plugin, open its Overview to see which parts failed during this session. Other parts can keep working. Reload to retry or disable the plugin.

Settings stores snapshots in IndexedDB. A snapshot has no filesystem path to open in an external editor. For a shared installation managed from the frontend checkout, follow [Checkout installations](./plugins-development.md#checkout-installations).
