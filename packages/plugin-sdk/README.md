# Plugin SDK for T3 Code

> **Unofficial community SDK by Christopher Lally.** This project is not affiliated with, endorsed by, or maintained by T3 Tools, Inc.

Build and preview React plugins for the [community frontend](https://github.com/ChrisLally/t3code-plugins) in a Vite project.

```sh
pnpm add -D t3code-plugins-sdk
```

Import `t3Plugin` from `t3code-plugins-sdk/vite`, plugin types from `t3code-plugins-sdk/types` and the host UI declarations with `/// <reference types="t3code-plugins-sdk/host" />`.

Set `hostModules: true` in your manifest’s T3 extension when importing React or shared UI. Check `plugin-host.json` in the target frontend for available exports. The SDK records static imports for validation before activation. Test the packaged plugin in Desktop because standalone previews have no host modules.

See the [SDK guide and Vite options](https://github.com/ChrisLally/t3code-plugins/blob/main/docs/user/plugins-sdk.md), [development guide](https://github.com/ChrisLally/t3code-plugins/blob/main/docs/user/plugins-development.md) and [UI reference](https://github.com/ChrisLally/t3code-plugins/blob/main/docs/user/plugins-ui.md).

To migrate from the combined package, replace the `t3code-plugins` development dependency with `t3code-plugins-sdk` and update those three import paths. Keep the manifest key and output folder unchanged. The Desktop installation command remains `npx t3code-plugins@latest`.
