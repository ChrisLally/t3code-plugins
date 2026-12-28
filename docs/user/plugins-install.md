# Install and manage plugins

Open **Settings → Plugins → Install plugin**. Use **Browse** to load the [plugin catalog](https://github.com/ChrisLally/t3code-plugin-catalog) from GitHub and see local development plugins, **GitHub** to inspect a public repository, folder or marketplace URL, or **Local folder** to pick a directory on this device.

Review the description, source, revision and requested access. If you trust the package, choose **Install plugin**. GitHub installs use the displayed commit. You can install from a folder on this device even if the server runs elsewhere.

## Enable or disable

Use the switch beside the plugin. Enabling, disabling and uninstalling take effect immediately. If an update replaces JavaScript already loaded in this window, save unfinished work and choose **Reload frontend** when prompted. You can also pick up the update the next time you launch Desktop.

## Inspect or edit

The same Overview appears during installation, review and after installation. Expand **Installation details** at the bottom of an installed plugin’s Overview to check its source and revision. Use **Source** to search files by path and preview them without running the plugin. Use the pencil to edit an installed copy, then review and approve the changes. This leaves the original GitHub repository or folder untouched. The editor button opens the original file when a connected T3 environment can verify the source, manifest and selected text file. In development, Source automatically finds the connected environment serving the checkout. Edit files inline or open them in your preferred editor without adding a T3 project.

## Update or remove

The client saves the reviewed copy and its update source in this browser or Desktop profile for this frontend installation. Clearing site data removes it. Open an installed plugin and select **Settings** to check for updates (GitHub installs check the selected branch and local folders prompt you to select the folder again), inspect the file diff, and apply updates explicitly — or choose **Uninstall plugin** to remove the stored copy without deleting source files. If a checkout already supplies the same ID, manage that plugin in the checkout.

Settings stores snapshots in IndexedDB. A snapshot has no filesystem path to open in an external editor. For a shared installation managed from the frontend checkout, follow [Checkout installations](./plugins-development.md#checkout-installations).
