---
seo:
  description: "Understand what JavaScript and sandboxed HTML plugins can access in T3 Code Desktop, what to review before installing, and how to report a vulnerability."
---

# Security and permissions

## Before you install

JavaScript plugins run with the frontend’s privileges, including access to connected environments, conversations and commands. Review each changed build before enabling it. Settings and the CLI calculate the same revision for the same package. It covers the manifest, entry file, README, declared icons and screenshots, plus any extra files in a checkout build. It does not identify the author.

A JavaScript plugin can run code as soon as it loads. Only install code you trust with the same access you give the frontend. Disabling a plugin stops its mounted components. It cannot undo commands or data transfers that already happened.

JavaScript plugins can also save data on your device, such as in `localStorage` or IndexedDB. T3 Code doesn’t separate this data by plugin, so other JavaScript plugins can read it. It stays after you disable or uninstall the plugin, and T3 Code can’t list or delete it for you. Check the plugin’s README for what it saves and how to remove it.

**What this plugin uses** lists what the author says the plugin touches, such as conversations, files or device storage. T3 Code doesn’t enforce or verify it for JavaScript plugins. Treat it as a guide for your review, not a limit.

With [Include in Update everything](./plugins-install.md#include-a-plugin-in-update-everything), one confirmation authorizes the listed updates without showing each diff. Plugin Manager and plugins from the community catalog are included unless you turn them off. Even if the author declares the same access, new JavaScript can change what the plugin does. Turn this option off if you want to inspect every change.

## Plugin Manager updates

Plugin Manager updates run with full frontend access. The frontend only accepts them from the official release source. They install with **Update everything** unless you turn that off in Plugin Manager’s **Settings**. To see the exact commit and changes first, open the update from **Settings → Plugins**. An ordinary folder or catalog install cannot replace Plugin Manager. [Development mode](./plugins-development.md#plugin-manager) can run a build from a folder you trust, which skips the official source check. Each build needs your approval. The frontend keeps control of approvals and recovery.

## HTML sandbox

HTML pages run in a sandboxed frame without direct access to the parent document, desktop bridge or host modules. They can’t use `localStorage` or IndexedDB. Review the requested API origins. The policy restricts common requests such as fetch, but WebRTC may still connect beyond the listed APIs. Keep credentials and sensitive data out of HTML plugins. Only enable [development mode](./plugins-development.md#development-mode) for an HTML folder if you trust everyone and every agent that can write to it. They can replace the page without another prompt while the requested access stays the same.

## Report a vulnerability

[Report a vulnerability privately on GitHub](https://github.com/ChrisLally/t3code-plugins/security/advisories/new) for this frontend, the installer, SDK or docs site. Include the affected version and steps to reproduce. Remove secrets and private data.

For individual plugins, contact the plugin maintainer privately. For upstream T3 Code, follow [T3’s security policy](https://t3.codes/security-policy).

See [Privacy](./plugins-privacy.md) for how the site and frontend handle data.
