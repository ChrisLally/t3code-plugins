# Plugin catalog

Open **Settings → Plugins → Install plugin → Browse** to see plugins from saved catalogs. The [community catalog](https://github.com/ChrisLally/t3code-plugin-catalog) is included by default. You can filter by catalog. Review a listing before installing it, especially when multiple catalogs offer the same plugin ID.

## Save a catalog

1. Go to **Install plugin → Browse → Manage → Add catalog** and give the catalog a name.
2. Choose **Environment** and select a folder on a connected environment, or choose **GitHub** and paste a public repository or folder URL containing `marketplace.json`.
3. Choose **Add catalog** to check and save it. Close **Manage** to review the available plugins.

An environment folder can contain a `marketplace.json` file or simply hold individual plugin folders. An explicit catalog takes precedence. Without one, Browse checks only immediate subfolders for `plugin.json`. Use simple folder names like `my-dashboard`. Browse reports unsupported names and unfinished manifests alongside working entries. Hidden directories and `node_modules` are skipped. For more than 100 folders, use an explicit catalog.

Catalogs are saved on this client. Browse loads catalogs when you open the installer or change the catalog list. Switching tabs or canceling a review keeps the results. Reopen **Install plugin** after an agent adds a plugin or an environment reconnects. Discovery does not activate new code. To update a copy already installed, [check for updates](./plugins-install.md#update-or-remove) on that plugin.

In **Manage**, use **Visible** to show or hide any catalog. To remove a catalog you added, select its trash icon and confirm. Browse skips hidden and removed catalogs. Installed copies keep their original update paths and continue to work offline. You can also [install individual plugins](./plugins-install.md) without saving a catalog.

If the catalog list cannot be read, open **Manage**, choose **Reset catalogs** and confirm. This clears custom catalogs and restores the community catalog for this frontend installation. Installed plugins and approvals stay intact.

## Community plugins

| Plugin           | Where to try it                                                                   |
| ---------------- | --------------------------------------------------------------------------------- |
| Counter          | Open a thread surface and inspect the frame checks.                               |
| GitHub Dashboard | Open the GitHub surface to query public data.                                     |
| Project Notes    | Write temporary text in **Settings → Tools → Notes**. Leaving the tab clears it.  |
| Interface Extras | Enable **Keep settings search visible** in **Settings → Appearance → Interface**. |
| Fide             | Sign in to Fide for workspace and app management.                                 |

## Share a plugin

Put the [package files](./plugins-api.md) in a public GitHub repository. Share its URL or the URL of the folder containing `plugin.json`. Use a branch name without slashes for folder URLs. Readers can paste the URL into **Install plugin → GitHub**.

For several plugins, put a `marketplace.json` at the repository root. Each source points to a plugin directory relative to that root.

```json
{
  "plugins": [{ "name": "my-dashboard", "source": "./plugins/my-dashboard" }]
}
```

Compare the [working catalog](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/marketplace.json). To test locally, choose **Local folder** and select the catalog root.
