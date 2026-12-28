# Plugin catalog

**Browse** lists the [community catalog](https://github.com/ChrisLally/t3code-plugin-catalog) and available development plugins. Select a listing to fetch the package at the same commit. Review each plugin before installing it.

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
