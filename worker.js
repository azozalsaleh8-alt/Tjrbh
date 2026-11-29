import { Resvg, initWasm } from "@resvg/resvg-wasm";
import wasm from "@resvg/resvg-wasm/index_bg.wasm?module";

const FONT_URL =
  "https://raw.githubusercontent.com/google/fonts/main/ofl/roboto/Roboto%5Bwdth,wght%5D.ttf";

const ALLOWED_AVATAR_HOSTS = new Set([
  "cdn.discordapp.com",
  "media.discordapp.net",
  "images-ext-1.discordapp.net",
  "images-ext-2.discordapp.net"
]);

let wasmReady;
let fontReady;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*"
};

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&apos;"
  }[c]));
}

function toInt(value, fallback) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.floor(n) : fallback;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function readNumber(params, key, fallback, min = 0) {
  return Math.max(min, toInt(params.get(key), fallback));
}

function toBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }

  return btoa(binary);
}

async function getFontBuffer() {
  fontReady ??= fetch(FONT_URL).then(async response => {
    if (!response.ok) {
      throw new Error("Failed to load font");
    }

    return new Uint8Array(await response.arrayBuffer());
  });

  return fontReady;
}

async function getAvatarDataUrl(rawUrl) {
  if (!rawUrl) return "";

  try {
    const url = new URL(rawUrl);

    if (url.protocol !== "https:") return "";
    if (!ALLOWED_AVATAR_HOSTS.has(url.hostname)) return "";

    url.pathname = url.pathname.replace(/\.(gif|webp|jpe?g)$/i, ".png");
    url.searchParams.set("size", "256");

    const response = await fetch(url.toString(), {
      redirect: "error",
      cf: {
        cacheTtl: 3600,
        cacheEverything: true
      }
    });

    if (!response.ok) return "";

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.startsWith("image/")) return "";

    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > 2_000_000) return "";

    return `data:${contentType.split(";")[0]};base64,${toBase64(bytes)}`;
  } catch {
    return "";
  }
}

function buildSvg({
  name,
  username,
  level,
  xp,
  required,
  rank,
  avatar
}) {
  const progress = clamp(xp / required, 0, 1);
  const barWidth = Math.round(700 * progress);
  const xpText = `${xp} / ${required} XP`;

  return `
  <svg xmlns="http://www.w3.org/2000/svg"
    width="1000"
    height="320"
    viewBox="0 0 1000 320">

    <defs>
      <clipPath id="avatarClip">
        <circle cx="135" cy="160" r="86"/>
      </clipPath>
    </defs>

    <rect
      x="2"
      y="2"
      width="996"
      height="316"
      rx="28"
      fill="#0B0B0B"
      stroke="#A020F0"
      stroke-width="3"
    />

    <circle
      cx="135"
      cy="160"
      r="90"
      fill="#171717"
      stroke="#A020F0"
      stroke-width="5"
    />

    ${
      avatar
        ? `
      <image
        href="${avatar}"
        x="49"
        y="74"
        width="172"
        height="172"
        preserveAspectRatio="xMidYMid slice"
        clip-path="url(#avatarClip)"
      />
    `
        : `
      <circle cx="135" cy="135" r="28" fill="#A020F0" />
      <rect x="84" y="176" width="102" height="44" rx="22" fill="#A020F0" />
    `
    }

    <g font-family="Roboto, Arial, sans-serif" font-weight="700">
      <text x="260" y="78" font-size="38" fill="#FFFFFF">
        ${name}
      </text>

      <text x="260" y="112" font-size="22" fill="#9A9A9A">
        @${username}
      </text>

      <text x="790" y="152" font-size="18" fill="#A8A8A8" text-anchor="middle">
        RANK
      </text>

      <text x="790" y="194" font-size="36" fill="#A020F0" text-anchor="middle">
        #${rank}
      </text>

      <text x="920" y="152" font-size="18" fill="#A8A8A8" text-anchor="middle">
        LEVEL
      </text>

      <text x="920" y="194" font-size="36" fill="#A020F0" text-anchor="middle">
        ${level}
      </text>

      <rect
        x="260"
        y="220"
        width="700"
        height="36"
        rx="18"
        fill="#2A2A2A"
      />

      <rect
        x="260"
        y="220"
        width="${barWidth}"
        height="36"
        rx="18"
        fill="#A020F0"
      />

      <text
        x="610"
        y="244"
        font-size="18"
        fill="#FFFFFF"
        text-anchor="middle"
      >
        ${xpText}
      </text>
    </g>
  </svg>`;
}

export default {
  async fetch(request) {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    const url = new URL(request.url);
    const p = url.searchParams;

    const name = escapeXml((p.get("name") || "Discord User").slice(0, 30));
    const username = escapeXml((p.get("username") || "username").slice(0, 32));
    const level = readNumber(p, "level", 3, 0);
    const xp = readNumber(p, "xp", 168, 0);
    const required = Math.max(1, readNumber(p, "required", 295, 1));
    const rank = readNumber(p, "rank", 6, 1);

    const avatar = await getAvatarDataUrl(p.get("avatar"));
    const svg = buildSvg({
      name,
      username,
      level,
      xp,
      required,
      rank,
      avatar
    });

    const format = (p.get("format") || "png").toLowerCase();

    if (format === "svg") {
      return new Response(svg, {
        headers: {
          ...corsHeaders,
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "no-store"
        }
      });
    }

    try {
      wasmReady ??= initWasm(wasm);
      await wasmReady;

      const fontBuffer = await getFontBuffer();

      const renderer = new Resvg(svg, {
        font: {
          fontBuffers: [fontBuffer],
          loadSystemFonts: false,
          defaultFontFamily: "Roboto"
        }
      });

      const png = renderer.render().asPng();

      return new Response(png, {
        headers: {
          ...corsHeaders,
          "Content-Type": "image/png",
          "Cache-Control": "no-store"
        }
      });
    } catch (error) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: String(error)
        }),
        {
          status: 500,
          headers: {
            ...corsHeaders,
            "Content-Type": "application/json; charset=utf-8"
          }
        }
      );
    }
  }
};