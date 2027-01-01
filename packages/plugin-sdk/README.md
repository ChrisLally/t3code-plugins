# Plugin SDK for T3 Code

> **Unofficial community SDK by Christopher Lally.** This project is not affiliated with, endorsed by, or maintained by T3 Tools, Inc.

Build and preview React plugins for the [community frontend](https://github.com/ChrisLally/t3code-plugins) in a Vite project.

```sh
pnpm add -D t3code-plugins-sdk
```

Import `t3Plugin` from `t3code-plugins-sdk/vite`, plugin types from `t3code-plugins-sdk/types` and the host UI declarations with `/// <reference types="t3code-plugins-sdk/host" />`.

Declare React views in `contribute.views` using `PluginViewProps`. Set `minFrontendVersion` in your manifest extension to the earliest frontend release your plugin needs. The preview lets you choose a view and container. Views with a `ThreadDetails` component also offer **Thread details**, which shows the compact component in a narrow card using the preview chat. If you use a separate preview entry, include the component there too. Set `preview.context` to `null` to test without a chat.

[Composer actions and banners](https://github.com/ChrisLally/t3code-plugins/blob/main/docs/user/plugins-javascript.md#composer) can run in the standalone preview without a view. Choose **Composer · Chat** or **Composer · Draft** to try text selection, insertion, focus and simulated attachments.

Start with the [React surface template](https://github.com/ChrisLally/t3code-plugin-catalog/tree/main/templates/react-surface). Set `hostModules: true` in your manifest’s T3 extension when importing React or shared UI. The SDK forwards top-level `~/components/ui/*` imports automatically. Use `extraHostModules` for other shared paths.

The host types cover all top-level UI modules as of the SDK build. Only the documented subset is supported. The SDK and frontend ship independently. [Check the frontend inventory](https://plugins.christopherlally.com/plugins-sdk#check-frontend-compatibility) for available exports. The frontend checks static named imports before activation, but changes to props or behavior still need testing in Desktop. Standalone previews have no T3 host modules.

See the [SDK guide and Vite options](https://github.com/ChrisLally/t3code-plugins/blob/main/docs/user/plugins-sdk.md), [development guide](https://github.com/ChrisLally/t3code-plugins/blob/main/docs/user/plugins-development.md) and [UI reference](https://github.com/ChrisLally/t3code-plugins/blob/main/docs/user/plugins-ui.md).

To migrate from the combined package, replace the `t3code-plugins` development dependency with `t3code-plugins-sdk` and update those three import paths. Keep the manifest key and output folder unchanged. The Desktop installation command remains `npx t3code-plugins@latest`.
