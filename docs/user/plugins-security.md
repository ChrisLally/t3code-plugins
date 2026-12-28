# Security and permissions

## Before you install

JavaScript plugins run with the frontend’s privileges, including access to connected environments, conversations and commands. Review each changed build before enabling it. Settings and the CLI calculate the same revision for the same package. It covers the manifest, entry file, README, declared icons and screenshots, plus any extra files in a checkout build. It does not identify the author.

A JavaScript plugin can run code as soon as it loads. Only install code you trust with the same access you give the frontend. Disabling a plugin stops its mounted components. It cannot undo commands or data transfers that already happened.

## HTML sandbox

HTML pages run in a sandboxed frame without direct access to the parent document, desktop bridge or host modules. Review the requested API origins. The policy restricts common requests such as fetch, but WebRTC may still connect beyond the listed APIs. Keep credentials and sensitive data out of HTML plugins.

## Development sources

A development plugin runs the current checkout source while enabled. Changes can take effect without a new package review. Only point `T3_PLUGIN_DIR` at directories you trust. Use [the saved package](./plugins-development.md) to test the code other users will install.
