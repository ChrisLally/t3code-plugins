# Plugins overview

Plugins add features to the [community frontend for T3 Code Desktop](https://github.com/ChrisLally/t3code-plugins). Stock Desktop can load this frontend through **View → Use Custom Frontend…**. The bundled frontend does not include these plugin controls. Your T3 server and agents stay the same.

## Try a plugin

1. [Build and select the frontend](https://github.com/ChrisLally/t3code-plugins#try-the-github-checkout) on the computer running Desktop.
2. Open **Settings → Plugins → Install plugin → Browse**. Select **Counter**, review its files and access, then install it if you trust it.
3. In a thread, open the right panel and choose **Open a surface** or **+**, then **Counter**. Increment the counter and switch tabs. The value stays until you close the surface.

[Manage installed plugins](./plugins-install.md) or [explore the catalog](./plugins-catalog.md). You can return to the bundled frontend at any time from **View → Restore Bundled Frontend**.

## Choose a format

- [HTML surfaces](./plugins-html.md) run in a sandboxed frame in a thread. Use one for a self-contained dashboard or utility.
- [JavaScript plugins](./plugins-javascript.md) run inside the frontend. Use one for Settings, project menus, sidebar controls or shared subscriptions. Read [Security and permissions](./plugins-security.md) before enabling one.

[Build your first plugin](./plugins-first.md) with two files and no build tools.
