import { Resvg } from "@resvg/resvg-wasm";
import type { Plugin } from "./catalog";

function escape(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function text(x: number, y: number, value: string, size: number, color = "#fff", bold = false) {
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${bold ? 700 : 400}" fill="${color}" letter-spacing="${-size * (bold ? 0.045 : 0.012)}">${escape(value)}</text>`;
}

function lines(value: string, width: number, max: number) {
  const words = value.trim().split(/\s+/);
  const rows = [""];
  for (const word of words) {
    const i = rows.length - 1;
    if (rows[i] && rows[i].length + word.length >= width) {
      if (rows.length === max) {
        rows[i] = rows[i].slice(0, width - 1) + "…";
        break;
      }
      rows.push("");
    }
    rows[rows.length - 1] += (rows.at(-1) ? " " : "") + word;
  }
  return rows.map((row) => (row.length > width ? row.slice(0, width - 1) + "…" : row));
}

function settings() {
  return `<g transform="translate(608 112)">
    <rect width="660" height="414" rx="26" fill="#141414" stroke="#383838" stroke-width="2"/>
    <path d="M0 66H660" stroke="#303030"/>
    ${["#ff6059", "#ffbd44", "#28c840"].map((fill, i) => `<circle cx="${30 + i * 24}" cy="33" r="7" fill="${fill}"/>`).join("")}
    ${text(124, 41, "Settings   /   Plugins", 21, "#ccc")}
    ${text(35, 129, "Installed plugins", 26, "white", true)}
    <rect x="393" y="96" width="157" height="46" rx="11" fill="white"/>
    ${text(409, 126, "+ Install plugin", 19, "black", true)}
    <rect x="30" y="167" width="536" height="217" rx="16" fill="#1d1d1d" stroke="#303030"/>
    ${["Interface Extras", "Fide", "GitHub"]
      .map(
        (name, i) => `<g transform="translate(53 ${203 + i * 72})">
      ${i ? '<path d="M-22 -36H512" stroke="#333"/>' : ""}
      <g stroke="#ddd" stroke-width="2.4" stroke-linecap="round" fill="none">${
        [
          '<path d="M0 -7h6m7 0h12M0 7h13m7 0h5"/><circle cx="9" cy="-7" r="3"/><circle cx="17" cy="7" r="3"/>',
          '<path d="M3 10V-10H23M3 0H16" stroke-width="5"/>',
          '<path d="M5 -5V5M20 -5Q20 1 6 1"/><circle cx="5" cy="-8" r="3"/><circle cx="5" cy="8" r="3"/><circle cx="20" cy="-8" r="3"/>',
        ][i]
      }</g>
      ${text(46, 8, name, 23)}
      <rect x="403" y="-14" width="48" height="28" rx="14" fill="${i === 2 ? "#444" : "#fafafa"}"/>
      <circle cx="${i === 2 ? 417 : 437}" r="10" fill="${i === 2 ? "#aaa" : "#171717"}"/>
      <path d="M478 -6l6 6-6 6" fill="none" stroke="#999" stroke-width="2"/>
    </g>`,
      )
      .join("")}
  </g>`;
}

// The card needs at most one icon and one screenshot.
export function cardImages({ icon, screenshots }: Plugin) {
  const first = screenshots?.[0];
  return {
    icon:
      !icon || typeof icon === "string"
        ? icon
        : "mask" in icon
          ? icon.mask
          : "src" in icon
            ? icon.src
            : icon.dark,
    shot: first?.dark ?? first?.src ?? first?.light,
  };
}

type Art = { [key in keyof ReturnType<typeof cardImages>]?: string };

function icon(plugin: Plugin, art: string | undefined, x: number, y: number, size: number) {
  const { icon } = plugin;
  if (!art) return text(x, y + size * 0.83, plugin.title.slice(0, 1), size, "white", true);
  const img = `<image width="${size}" height="${size}" xlink:href="${art}"/>`;
  return `<g transform="translate(${x} ${y})">${
    typeof icon === "object" && "mask" in icon
      ? `<mask id="icon"><g filter="url(#white)">${img}</g></mask><rect width="${size}" height="${size}" fill="white" mask="url(#icon)"/>`
      : img
  }</g>`;
}

export function renderCard(
  logo: string,
  fontBuffers: Uint8Array[],
  plugin?: Plugin,
  art: Art = {},
) {
  const { shot } = art;
  const title = plugin ? lines(plugin.title, shot ? 13 : 18, 2) : ["Plugins for", "T3 Code"];
  const size = plugin
    ? Math.min(86, (shot ? 750 : 1050) / Math.max(...title.map((t) => t.length)))
    : 94;
  const top = plugin ? (shot ? 308 : 274) : 292;
  const baseline = top + (title.length - 1) * size;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630" font-family="DM Sans">
    <defs>
      <filter id="white"><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1 0"/></filter>
      <clipPath id="shot"><rect x="582" y="119" width="640" height="400" rx="20"/></clipPath>
    </defs>
    <rect width="1200" height="630" fill="#070707"/>
    <g transform="translate(64 55) scale(1.55)" fill="white" color="white">${logo.slice(logo.indexOf(">") + 1, logo.lastIndexOf("</svg>"))}</g>
    ${text(116, 84, "t3code-plugins", 29, "#eee", true)}
    ${title.map((line, i) => text(64, top + i * size, line, size, "white", true)).join("")}
    ${
      plugin
        ? lines(plugin.description ?? "", shot ? 30 : 42, 3)
            .map((line, i) => text(65, baseline + 56 + 37 * i, line, 28, "#bcbcbc"))
            .join("")
        : text(67, 456, "Community plugins for Desktop", 30, "#bcbcbc")
    }
    ${text(65, 574, "plugins.christopherlally.com", 23, "#929292")}
    ${
      !plugin
        ? settings()
        : shot
          ? `${icon(plugin, art.icon, 67, 154, 60)}
      <rect x="570" y="107" width="670" height="424" rx="30" fill="#202020" stroke="#444"/>
      <image x="582" y="119" width="640" height="400" clip-path="url(#shot)" xlink:href="${shot}"/>`
          : `<rect x="795" y="151" width="328" height="328" rx="76" fill="#181818" stroke="#383838" stroke-width="2"/>${icon(plugin, art.icon, 867, 223, 184)}`
    }
  </svg>`;
  const renderer = new Resvg(svg, { font: { fontBuffers, loadSystemFonts: false } });
  try {
    const rendered = renderer.render();
    try {
      return rendered.asPng();
    } finally {
      rendered.free();
    }
  } finally {
    renderer.free();
  }
}
