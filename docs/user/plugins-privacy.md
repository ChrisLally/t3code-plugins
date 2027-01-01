---
seo:
  description: "Learn what the site, installer, and frontend store on your device and when they contact external services."
---

# Privacy

[Chris Lally](https://christopherlally.com) maintains this unofficial community project independently of T3 Tools.

## Documentation site

You can read the guides without an account. The site has no built-in advertising or analytics. Your browser remembers your theme preference, and the interactive demo keeps changes in memory. Copy buttons write to your clipboard. You decide whether to paste the text into an agent chat.

When you open a GitHub preview link or submit a repository URL, your browser requests public plugin metadata and artwork directly from GitHub. The URL is stored in the link after `#` so you can share the preview. Only enter public links.

Cloudflare hosts the public site and may process request data such as your IP address to deliver and protect it. See [Cloudflare’s privacy policy](https://www.cloudflare.com/privacypolicy/).

## Installation and updates

Running the installer contacts npm for the installer package and GitHub for frontend releases. The frontend checks GitHub for updates. Opening Browse requests visible GitHub catalogs, even when a default filter is selected. Installing or checking GitHub plugins also contacts GitHub.

A manual update check from the sidebar or Desktop’s About page contacts GitHub for Plugin Manager and installed GitHub plugins. It also reads saved plugin folders in connected environments. [Automatic plugin checks](./plugins-install.md#check-for-updates-automatically) make the same requests periodically. Opening **Update everything** uses the results already on this device. It doesn’t start another plugin check. Disabling a plugin leaves it in these checks. Hiding or removing a catalog leaves installed plugins’ update sources intact.

See the privacy policies for [npm](https://docs.npmjs.com/policies/privacy) and [GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).

## Installed plugins

Desktop stores plugins installed through Settings, saved catalogs and approvals in your local profile. [Uninstalling a plugin](./plugins-install.md#update-or-remove) removes the installed copy. Original source files and data already sent to other services remain separate.

JavaScript plugins can access conversations and connected environments. Review [permissions](./plugins-security.md) and the plugin author’s privacy practices before enabling one. Your T3 Code settings, providers and connected services still govern how they handle your data.
