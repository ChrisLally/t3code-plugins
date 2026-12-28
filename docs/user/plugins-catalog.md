# Plugin catalog

Open **Settings → Plugins → Install plugin → Browse** to see saved sources and development plugins. The [community catalog](https://github.com/ChrisLally/t3code-plugin-catalog) is included by default. You can filter by source. Review a listing before installing it, especially when multiple sources offer the same plugin ID.

## Save a source

1. Go to **Settings → Plugins → Plugin sources → Add source** and give the source a name.
2. Choose **Environment** and select a folder on a connected environment, or choose **GitHub** and paste a public repository or folder URL containing `marketplace.json`.
3. Choose **Add source** to check and save it. Open **Install plugin → Browse** to review the available plugins.

An environment folder can contain a `marketplace.json` file or simply hold individual plugin folders. An explicit catalog takes precedence. Without one, Browse checks only immediate subfolders for `plugin.json`. Use simple folder names like `my-dashboard`. Browse reports unsupported names and unfinished manifests alongside working entries. Hidden directories and `node_modules` are skipped. For more than 100 folders, use an explicit catalog.

Sources are saved on this client. Browse loads sources once per install dialog. Switching tabs or canceling a review keeps the results. Choose **Refresh sources** after an agent adds a plugin or an environment reconnects. Discovery does not activate new code. To update a copy already installed, [check for updates](./plugins-install.md#update-or-remove) on that plugin.

Removing a source stops listing it in Browse. Installed copies keep their original update paths and continue to work offline. You can also [install individual plugins](./plugins-install.md) without saving a source.

If the source list cannot be read, choose **Reset sources** and confirm. This clears custom sources and restores the community catalog for this frontend installation. Installed plugins and approvals stay intact.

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
