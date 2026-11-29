import { Resvg, initWasm } from "@resvg/resvg-wasm";
import wasm from "@resvg/resvg-wasm/index_bg.wasm?module";

let ready;

export default {
  async fetch(request) {
    const p = new URL(request.url).searchParams;

    const escape = value => String(value).replace(
      /[&<>"']/g, c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;"
      }[c])
    );

    const number = (key, fallback) => {
      const n = Number(p.get(key) ?? fallback);
      return Number.isFinite(n)
        ? Math.max(0, Math.floor(n))
        : fallback;
    };

    const name = escape((p.get("name") || "Discord User").slice(0, 30));
    const username = escape((p.get("username") || "username").slice(0, 32));
    const level = number("level", 3);
    const xp = number("xp", 168);
    const required = Math.max(1, number("required", 295));
    const rank = number("rank", 6);
    const width = 700 * Math.min(1, xp / required);

    let avatar = "";

    try {
      const url = new URL(p.get("avatar"));

      if (
        url.protocol === "https:" &&
        url.hostname === "cdn.discordapp.com"
      ) {
        url.pathname = url.pathname.replace(
          /\.(gif|webp|jpe?g)$/i, ".png"
        );
        url.searchParams.set("size", "256");

        const response = await fetch(url, {
          redirect: "error"
        });

        if (response.ok) {
          const bytes = new Uint8Array(
            await response.arrayBuffer()
          );

          if (bytes.length <= 2000000) {
            avatar = "data:image/png;base64," +
              btoa(Array.from(bytes, b =>
                String.fromCharCode(b)
              ).join(""));
          }
        }
      }
    } catch {}

    const svg = `
    <svg xmlns="http://www.w3.org/2000/svg"
      width="1000" height="320"
      viewBox="0 0 1000 320">

      <defs>
        <clipPath id="avatar">
          <circle cx="135" cy="160" r="87"/>
        </clipPath>
      </defs>

      <rect x="2" y="2" width="996" height="316"
        rx="28" fill="#0B0B0B"
        stroke="#A020F0" stroke-width="3"/>

      <circle cx="135" cy="160" r="90"
        fill="#171717" stroke="#A020F0"
        stroke-width="5"/>

      ${avatar ? `
        <image href="${avatar}"
          x="48" y="73"
          width="174" height="174"
          clip-path="url(#avatar)"/>
      ` : `
        <circle cx="135" cy="135" r="29"
          fill="#A020F0"/>
        <rect x="85" y="175" width="100"
          height="45" rx="23" fill="#A020F0"/>
      `}

      <g font-family="Roboto" font-weight="bold">

        <text x="260" y="75"
          font-size="36" fill="#FFFFFF">
          ${name}
        </text>

        <text x="260" y="110"
          font-size="21" fill="#999999">
          @${username}
        </text>

        <text x="785" y="155"
          font-size="17" fill="#AAAAAA"
          text-anchor="middle">RANK</text>

        <text x="785" y="193"
          font-size="36" fill="#A020F0"
          text-anchor="middle">#${rank}</text>

        <text x="920" y="155"
          font-size="17" fill="#AAAAAA"
          text-anchor="middle">LEVEL</text>

        <text x="920" y="193"
          font-size="36" fill="#A020F0"
          text-anchor="middle">${level}</text>

        <rect x="260" y="220" width="700"
          height="36" rx="18" fill="#292929"/>

        <rect x="260" y="220" width="${width}"
          height="36" rx="18" fill="#A020F0"/>

        <text x="610" y="244"
          font-size="18" fill="#FFFFFF"
          text-anchor="middle">
          ${xp} / ${required} XP
        </text>

      </g>
    </svg>`;

    if (p.get("format") === "svg") {
      return new Response(svg, {
        headers: {
          "Content-Type": "image/svg+xml"
        }
      });
    }

    try {
      ready ??= initWasm(wasm);
      await ready;

      const font = await fetch(
        "https://raw.githubusercontent.com/google/fonts/main/ofl/roboto/Roboto%5Bwdth,wght%5D.ttf"
      );

      if (!font.ok) {
        throw new Error("Font loading failed");
      }

      const renderer = new Resvg(svg, {
        font: {
          fontBuffers: [
            new Uint8Array(await font.arrayBuffer())
          ],
          loadSystemFonts: false,
          defaultFontFamily: "Roboto"
        }
      });

      return new Response(renderer.render().asPng(), {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "no-store"
        }
      });
    } catch (error) {
      return new Response(String(error), {
        status: 500
      });
    }
  }
};
// Rank API v2