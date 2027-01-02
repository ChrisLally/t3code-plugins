---
seo:
  description: "Explore community plugins for T3 Code Desktop and learn how to add, manage, or share a plugin catalog."
---

# Plugin catalog

Open **Settings → Plugins → Install plugin → Browse**. The [community catalog](https://github.com/ChrisLally/t3code-plugin-catalog) is included. Filter by catalog to check where a plugin comes from. Try searching for a task or a familiar term such as `tokens` or `bookmarks`. Search includes keywords even when they don’t appear on a card.

[Browse community plugins](https://plugins.christopherlally.com/catalog) to see screenshots, permissions and source files. To install one, copy its installation URL and paste it into **Install plugin → GitHub**. The website refreshes in the background, so recent changes may take a few minutes to appear. Desktop and the website both show each plugin’s latest release.

[Preview a GitHub plugin](https://plugins.christopherlally.com/preview) by pasting a public repository, plugin folder or `plugin.json` link. For a repository with a `marketplace.json`, choose a plugin from the list. Share the resulting URL to let others inspect the current manifest without installing the plugin.

## Choose plugins from a pack

A pack groups related plugins on the [catalog website](https://plugins.christopherlally.com/catalog/). Open a pack, choose a plugin and follow its installation steps. Desktop **Browse** lists plugins individually, without packs. There, **ID in use** means another source already supplies that plugin ID. Check the replacement carefully before installing.

Each plugin has its own installation, settings, updates and removal. Changing a pack leaves your installed plugins alone.

## Choose the default catalog

Open **Settings → Plugins → Plugin Manager → Settings**. Choose **All catalogs** or one visible catalog under **Default catalog**. This sets the initial filter for **Install plugin → Browse** on this device. Changing the filter in Browse only affects the open installer. Hiding or removing the default resets it to **All catalogs**.

You can manage catalogs here or use **Manage** in Browse. Both places edit the same list.

## Save a catalog

1. In **Browse**, choose **Manage → Add catalog** and enter a name.
2. Choose **GitHub** for a public repository or folder containing `marketplace.json`, or **Environment** for a connected folder of plugins.
3. Select **Add catalog**, then close **Manage**.

Reopen **Install plugin** to see new entries. [Update installed plugins](./plugins-install.md#update-or-remove) separately.

## Choose releases or the latest changes

In **Manage**, each GitHub catalog has an **Updates** setting. It covers browsing, installing and updating everything from that catalog.

- **Releases** is the default. You get a plugin’s new version when its author releases it. Plugins that have never been released use their latest files.
- **Latest from main** gives you every change as soon as it’s pushed, including unfinished work.

For the community catalog, this setting also covers Plugin Manager. Changing it checks for updates but installs nothing. If you switch back to **Releases** with a newer copy installed, you keep that copy until a newer release comes out.

## Hide or remove a catalog

In **Manage**, turn off **Visible** or use the trash icon to remove a catalog you added. Installed plugins keep working and retain their update sources.

[Missing entries or a catalog error?](./plugins-troubleshooting.md#catalog-problems)

## Choose search keywords

Think of someone who knows what they want to do but doesn’t know your plugin’s name. Choose up to five short, lowercase words or phrases they might type. Use fewer when the name and description already cover the obvious searches.

- Start with the task or object, such as `file history` or `table of contents`.
- Add a familiar alternative. Someone looking for Decisions might search for `bookmarks`.
- Reuse the wording of similar plugins where it fits. Include a provider or service only when the plugin has a specific feature for it.
- Skip filler like `plugin`, `t3` and `best`. Avoid repeating the same word in different forms.

For example, Cache Clock includes this top-level field in `plugin.json`.

```json
{ "keywords": ["tokens", "context window", "prompt caching", "claude", "expiry"] }
```

Copy the same field into the plugin’s entry in `marketplace.json`. Desktop searches that index without downloading every manifest. Folder scans without an index read the manifest directly. Keywords are optional and don’t appear as tags.

Try a keyword that isn’t in your description in **Install plugin → Browse**. Search ignores capitalization and matches phrases in the order typed.

## Share a plugin

Put the [package files](./plugins-api.md) in a public GitHub repository. Share its URL or the URL of the folder containing `plugin.json`. Use a branch name without slashes for folder URLs. Readers can paste the URL into **Install plugin → GitHub**.

For several plugins, put a `marketplace.json` at the repository root. Each source points to a plugin directory relative to that root.

```json
{
  "plugins": [
    { "name": "my-dashboard", "source": "./plugins/my-dashboard" },
    { "name": "project-notes", "source": "./plugins/project-notes" }
  ],
  "packs": [
    {
      "id": "project-starter",
      "title": "Project Starter",
      "description": "Check project status and keep notes.",
      "plugins": ["project-notes", "my-dashboard"]
    }
  ]
}
```

The optional `packs` list groups plugins on the catalog website and sets the display order. Give each pack a unique lowercase ID using letters, numbers and hyphens, a title and a description. List one or more plugin names from this catalog in the order you want them shown. Each name must match its manifest. A plugin can appear in several packs, once per pack. URLs and nested packs are unsupported.

### Release a version

By default, people get every change you push to your branch. To choose when they get an update, replace the plugin’s `source` with its released commit. This is the format Claude Code marketplaces use.

```json
{
  "name": "my-dashboard",
  "source": {
    "source": "git-subdir",
    "url": "https://github.com/owner/repository.git",
    "path": "plugins/my-dashboard",
    "ref": "my-dashboard-v1.2.0",
    "sha": "0123456789abcdef0123456789abcdef01234567"
  }
}
```

The commit must already be on the catalog’s own branch, and `marketplace.json` must be at its root. `ref` is optional and names the tag for readers. Raise the `version` in `plugin.json` for each release, because T3 Code only offers a release that is newer than the installed copy. If the commit isn’t on that branch or the folder is missing, people see an error and keep their current copy.

Compare the [working catalog](https://github.com/ChrisLally/t3code-plugin-catalog/blob/main/marketplace.json). To test locally, choose **Local folder** and select the catalog root.
