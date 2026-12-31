---
seo:
  description: "Explore community plugins for T3 Code Desktop and learn how to add, manage, or share a plugin catalog."
---

# Plugin catalog

Open **Settings → Plugins → Install plugin → Browse**. The [community catalog](https://github.com/ChrisLally/t3code-plugin-catalog) is included. Filter by catalog to check where a plugin comes from.

[Browse community plugins](https://plugins.christopherlally.com/catalog) to see screenshots, permissions and source files. To install one, copy its installation URL and paste it into **Install plugin → GitHub**. The website refreshes in the background, so recent changes may take a few minutes to appear. Desktop fetches the latest files from the catalog’s main branch.

[Preview a GitHub plugin](https://plugins.christopherlally.com/preview) by pasting a public repository, plugin folder or `plugin.json` link. For a repository with a `marketplace.json`, choose a plugin from the list. Share the resulting URL to let others inspect the current manifest without installing the plugin.

## Save a catalog

1. In **Browse**, choose **Manage → Add catalog** and enter a name.
2. Choose **GitHub** for a public repository or folder containing `marketplace.json`, or **Environment** for a connected folder of plugins.
3. Select **Add catalog**, then close **Manage**.

Reopen **Install plugin** to see new entries. [Update installed plugins](./plugins-install.md#update-or-remove) separately.

## Hide or remove a catalog

In **Manage**, turn off **Visible** or use the trash icon to remove a catalog you added. Installed plugins keep working and retain their update sources.

[Missing entries or a catalog error?](./plugins-troubleshooting.md#catalog-problems)

## Share a plugin

Put the [package files](./plugins-api.md) in a public GitHub repository. Share its URL or the URL of the folder containing `plugin.json`. Use a branch name without slashes for folder URLs. Readers can paste the URL into **Install plugin → GitHub**.

For several plugins, put a `marketplace.json` at the repository root. Each source points to a plugin directory relative to that root.

```json
{
  "plugins": [{ "name": "my-dashboard", "source": "./plugins/my-dashboard" }]
}
```

Compare the [working catalog](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/marketplace.json). To test locally, choose **Local folder** and select the catalog root.
