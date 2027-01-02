---
seo:
  description: "Build a simple HTML dashboard with two files and open it as a plugin in a T3 Code thread."
---

# Build your first plugin

Create a folder named `my-dashboard` on the computer running Desktop. Add these two files.

## plugin.json

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.1.0/plugin.schema.json",
  "name": "my-dashboard",
  "displayName": "My dashboard",
  "extensions": {
    "com.christopherlally.t3code-plugins": {
      "minFrontendVersion": "0.0.0-20270101.25",
      "format": "html"
    }
  }
}
```

## com.christopherlally.t3code-plugins/index.html

```html
<!doctype html>
<html lang="en">
  <meta charset="utf-8" />
  <title>My dashboard</title>
  <style>
    body {
      background: var(--background);
      color: var(--foreground);
      font: 1rem system-ui;
    }
  </style>
  <h1>My dashboard</h1>
  <button type="button">Show local time</button>
  <output></output>
  <script>
    document.querySelector("button").onclick = () => {
      document.querySelector("output").textContent = new Date().toLocaleTimeString();
    };
  </script>
</html>
```

## Try it

1. In **Settings → Plugins → Install plugin → Local folder**, select `my-dashboard`. Review both files and install.
2. Open a thread’s right panel, choose **+** or **Open a surface**, then **My dashboard**. Click **Show local time**.
3. Change the button label in your original file. Open the plugin, choose **Update from folder…** beside its switch, select the folder again, review the diff and apply it. Reopen the surface to see the new label.

The installed copy stays unchanged until you approve the update. See [HTML plugins](./plugins-html.md) for themes and network access.

Building with React or TypeScript? Get started with the [Plugin SDK](./plugins-sdk.md).
