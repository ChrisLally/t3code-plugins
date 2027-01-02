---
seo:
  description: "Fix missing plugin settings, installation problems, catalog errors, and frontend update issues in T3 Code Desktop."
---

# Troubleshooting

## Settings has no Plugins page

Open **View → Use Custom Frontend…** on the computer running Desktop. For an installer-managed build, select `~/.t3/frontends/t3code-plugins/current`. For a ZIP, select the extracted folder containing `index.html`.

If the frontend won't load, choose **View → Restore Bundled Frontend**. Then [install the frontend again](./plugins.md#install-the-frontend).

## Update manually

If **Update everything** asks you to update separately, finish the T3 Code updates and return to **Settings → About → Frontend**.

- **No Update button or local terminal?** Run `npx t3code-plugins@latest` on the computer running Desktop. On Windows, use PowerShell outside WSL. If you switched from a ZIP, select the new folder once in **View → Use Custom Frontend…**.
- **Still seeing the old version?** Reload the window and check **Settings → About**. The frontend, npm installer and Desktop have separate versions. Use the sidebar to finish any remaining Desktop update.
- **Running from source?** Pull the changes and [rebuild](https://github.com/ChrisLally/t3code-plugins#try-the-github-checkout). Development servers skip release checks.

## Update a ZIP installation

1. [Download and verify the new ZIP](./plugins.md#install-from-a-zip-without-nodejs). Extract it separately.
2. Quit Desktop and move the previous folder aside.
3. Put the new folder at the **same path**, with `index.html` directly inside. Reopen Desktop using the same profile.

If the update fails, quit Desktop and put the previous folder back.

## Plugin Manager fails to open

If an update fails to load or render, the frontend stops retrying that copy. Open **Settings → Plugins** and choose **Restore built-in Plugin Manager**. If the manager is still running, open its row first to find the restore button. Restoring removes the downloaded manager and reloads the bundled copy, even offline. Your other plugins, approval choices, sources and settings stay in place.

If the built-in copy fails, choose **Reload frontend**. A frontend upgrade that includes the same or a newer manager uses the bundled version.

## Plugin problems

- **Missing plugins?** Check your Desktop profile and selected frontend. Source checkouts and releases have separate installations. Clearing site data removes installed copies.
- **No changes after refreshing?** **Check for updates** skips local folders, copies edited on this device, disconnected environments and plugins waiting for a reload. The result names the plugins it skipped. [Update those separately](./plugins-install.md#update-or-remove).
- **Missing the Include in Update everything switch?** It appears for plugins installed from GitHub or a connected environment. Editing the installed copy clears the opt-in and hides the switch. Development mode hides it until you return to the original installation.
- **Update controls disabled?** If your organization has turned off updates, plugin checks and combined updates are unavailable. If a plugin is waiting for a reload, reload the frontend first.
- **Failed or Needs attention in the Status column?** Open **Overview** to see what failed. Reload to retry, or disable the plugin.
- **No editor button?** The installed copy has no filesystem path. Opening the original requires a connected environment that can verify the manifest and selected file. Use the pencil to edit the installed copy.
- **Can't uninstall a checkout plugin?** Manage it in the [frontend checkout](./plugins-development.md#checkout-installations).

## Missing host import

If a plugin reports that the frontend cannot provide a module or export, check **Settings → About → Frontend**. [Update the frontend](./plugins.md#update-the-frontend) and [check for a plugin update](./plugins-install.md#update-or-remove). You don’t need to install the SDK to run a plugin.

If the error persists, disable the plugin and send its author the full error, plugin revision and frontend version. Authors can [compare the imports with the frontend inventory](./plugins-sdk.md#check-frontend-compatibility).

## GitHub ownership changes

Updates follow the repository ID through renames. If ownership changes, review both accounts before applying an update. Another repository at the old address cannot supply updates.

For a saved catalog, choose **Accept new owner** only if you trust the new owner. Installed plugins still require individual review. A transfer of the built-in catalog requires a frontend update.

## Upgrading an early build

Save local edits from **Source** first. Reinstall plugins using the [current manifest](./plugins-api.md#package-files). If your build saved only GitHub URLs, reinstall those plugins and remove and re-add their catalogs to record repository IDs.

## Catalog problems

- **Missing entries?** Reconnect the environment and reopen **Install plugin**. A `marketplace.json` file takes precedence. Without one, environment catalogs scan immediate subfolders for `plugin.json`, skipping hidden folders and `node_modules`. Use a manifest for more than 100 folders.
- **Unreadable catalog list?** In **Browse → Manage**, choose **Reset catalogs** and confirm. This clears custom catalogs and restores the community catalog. Installed plugins and approvals stay intact.
