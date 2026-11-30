import { Resvg, initWasm } from "@resvg/resvg-wasm";
import wasm from "@resvg/resvg-wasm/index_bg.wasm?module";
import { createLeaderboardResponse } from "./leaderboard.js";

let wasmReady;

const VERSION = "6.0";
const ACCENT = "#FFE5A5";
const CARD_BG = "#0B0B0B";
const BAR_BG = "#292929";

const FONT_URLS = {
  english: [
    "https://cdn.jsdelivr.net/npm/@amar-ui-web/core@2.0.0/fonts/Roboto-Bold.ttf",
    "https://cdn.jsdelivr.net/npm/pdfmake@0.2.7/fonts/Roboto/roboto-bold.ttf"
  ],
  arabic: [
    "https://raw.githubusercontent.com/notofonts/noto-fonts/main/hinted/ttf/NotoSansArabic/NotoSansArabic-Bold.ttf",
    "https://cdn.jsdelivr.net/gh/notofonts/noto-fonts@main/hinted/ttf/NotoSansArabic/NotoSansArabic-Bold.ttf"
  ]
};

const fontCache = new Map();

const ALLOWED_HOSTS = new Set([
  "cdn.discordapp.com",
  "media.discordapp.net"
]);

async function ensureWasm() {
  wasmReady ??= initWasm(wasm);
  await wasmReady;
}

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&apos;"
  }[c]));
}

function parseIntSafe(value, fallback) {
  if (value === null || value === "") {
    return fallback;
  }

  const n = Number(value);

  return Number.isFinite(n)
    ? Math.max(0, Math.floor(n))
    : fallback;
}

function toBase64(bytes) {
  const chunks = [];

  for (let i = 0; i < bytes.length; i += 32768) {
    chunks.push(
      String.fromCharCode.apply(
        null,
        bytes.subarray(i, i + 32768)
      )
    );
  }

  return btoa(chunks.join(""));
}

function validFont(bytes) {
  if (bytes.length < 12) return false;

  return (
    (
      bytes[0] === 0 &&
      bytes[1] === 1 &&
      bytes[2] === 0 &&
      bytes[3] === 0
    ) ||
    (
      bytes[0] === 79 &&
      bytes[1] === 84 &&
      bytes[2] === 84 &&
      bytes[3] === 79
    )
  );
}

async function loadFont(type, ctx) {
  if (fontCache.has(type)) {
    return fontCache.get(type);
  }

  const cache = caches.default;

  const cacheKey = new Request(
    `https://font-cache.internal/rank-v3-${type}.ttf`
  );

  const cached = await cache.match(cacheKey);

  if (cached) {
    const bytes = new Uint8Array(
      await cached.arrayBuffer()
    );

    if (validFont(bytes)) {
      fontCache.set(type, bytes);
      return bytes;
    }
  }

  for (const url of FONT_URLS[type]) {
    try {
      const response = await fetch(url);

      if (!response.ok) continue;

      const bytes = new Uint8Array(
        await response.arrayBuffer()
      );

      if (!validFont(bytes)) continue;

      fontCache.set(type, bytes);

      if (ctx && ctx.waitUntil) {
        ctx.waitUntil(
          cache.put(
            cacheKey,
            new Response(bytes, {
              headers: {
                "Content-Type": "font/ttf",
                "Cache-Control": "public, max-age=31536000"
              }
            })
          )
        );
      }

      return bytes;

    } catch {
      continue;
    }
  }

  throw new Error(`Unable to load ${type} font`);
}

function detectMime(bytes) {
  if (bytes.length < 12) return null;

  if (
    bytes[0] === 137 &&
    bytes[1] === 80 &&
    bytes[2] === 78 &&
    bytes[3] === 71
  ) return "image/png";

  if (
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255
  ) return "image/jpeg";

  if (
    bytes[0] === 82 &&
    bytes[1] === 73 &&
    bytes[2] === 70 &&
    bytes[3] === 70 &&
    bytes[8] === 87 &&
    bytes[9] === 69 &&
    bytes[10] === 66 &&
    bytes[11] === 80
  ) return "image/webp";

  return null;
}

async function loadAvatar(raw) {
  if (!raw) {
    return { data: "", status: "missing" };
  }

  try {
    let url = new URL(
      raw.trim().replace(/^<|>$/g, "")
    );

    if (
      url.protocol !== "https:" ||
      !ALLOWED_HOSTS.has(url.hostname)
    ) {
      return { data: "", status: "blocked" };
    }

    if (
      /^\/embed\/avatars\/\d+\.png$/i.test(url.pathname)
    ) {
      url.search = "";
    } else {
      url.pathname = url.pathname.replace(
        /\.(gif|webp|jpe?g)$/i,
        ".png"
      );

      url.searchParams.delete("format");
      url.searchParams.delete("quality");
      url.searchParams.set("size", "256");
    }

    let response;

    for (let i = 0; i <= 3; i++) {
      response = await fetch(url.toString(), {
        redirect: "manual",
        headers: {
          "Accept": "image/png,image/jpeg,image/webp"
        }
      });

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get("location")
      ) {
        if (i === 3) {
          throw new Error("Too many redirects");
        }

        url = new URL(
          response.headers.get("location"),
          url
        );

        if (
          url.protocol !== "https:" ||
          !ALLOWED_HOSTS.has(url.hostname)
        ) {
          throw new Error("Blocked redirect");
        }

        continue;
      }

      break;
    }

    if (!response || !response.ok) {
      return { data: "", status: "http-error" };
    }

    const bytes = new Uint8Array(
      await response.arrayBuffer()
    );

    if (
      bytes.length === 0 ||
      bytes.length > 2 * 1024 * 1024
    ) {
      return { data: "", status: "invalid-size" };
    }

    const mime = detectMime(bytes);

    if (!mime) {
      return { data: "", status: "invalid-image" };
    }

    return {
      data: `data:${mime};base64,${toBase64(bytes)}`,
      status: "ok"
    };

  } catch {
    return { data: "", status: "fetch-error" };
  }
}

// ========================================
// RANK CARD
// ========================================

function createRankCard({
  name,
  username,
  level,
  xp,
  required,
  percentage,
  progressWidth,
  avatar
}) {
  return `<svg
    xmlns="http://www.w3.org/2000/svg"
    width="1000"
    height="320"
    viewBox="0 0 1000 320">

    <defs>
      <clipPath id="avatar">
        <circle cx="135" cy="160" r="87"/>
      </clipPath>

      <clipPath id="progress">
        <rect
          x="260"
          y="220"
          width="${progressWidth}"
          height="36"
          rx="18"/>
      </clipPath>
    </defs>

    <rect
      x="14"
      y="14"
      width="972"
      height="292"
      rx="30"
      fill="${CARD_BG}"
      stroke="${ACCENT}"
      stroke-width="3"/>

    <circle
      cx="135"
      cy="160"
      r="90"
      fill="#171717"
      stroke="${ACCENT}"
      stroke-width="5"/>

    ${
      avatar.data
        ? `<image
            href="${avatar.data}"
            x="48"
            y="73"
            width="174"
            height="174"
            preserveAspectRatio="xMidYMid slice"
            clip-path="url(#avatar)"/>`
        : `<circle
            cx="135"
            cy="135"
            r="29"
            fill="${ACCENT}"/>

          <rect
            x="85"
            y="175"
            width="100"
            height="45"
            rx="23"
            fill="${ACCENT}"/>`
    }

    <g
      font-family="Roboto, Noto Sans Arabic, sans-serif"
      font-weight="700">

      <text
        x="260"
        y="78"
        font-size="36"
        fill="#FFFFFF">${name}</text>

      <text
        x="260"
        y="113"
        font-size="21"
        fill="#999999">@${username}</text>

      <text
        x="260"
        y="193"
        font-size="28"
        fill="#FFFFFF">LEVEL :</text>

      <text
        x="380"
        y="193"
        font-size="32"
        fill="${ACCENT}">${level}</text>

      <text
        x="960"
        y="193"
        font-size="24"
        fill="#AAAAAA"
        text-anchor="end">${xp} / ${required} XP</text>

      <rect
        x="260"
        y="220"
        width="700"
        height="36"
        rx="18"
        fill="${BAR_BG}"/>

      ${
        progressWidth > 0
          ? `<rect
              x="260"
              y="220"
              width="${progressWidth}"
              height="36"
              rx="18"
              fill="${ACCENT}"/>`
          : ""
      }

      <text
        x="610"
        y="245"
        font-size="22"
        fill="#FFFFFF"
        text-anchor="middle">${percentage}%</text>

      ${
        progressWidth > 0
          ? `<text
              x="610"
              y="245"
              font-size="22"
              fill="${CARD_BG}"
              text-anchor="middle"
              clip-path="url(#progress)">${percentage}%</text>`
          : ""
      }

    </g>
  </svg>`;
}

// ========================================
// WELCOME CARD
// ========================================

function createWelcomeCard({
  name,
  username,
  members,
  avatar,
  nameLength
}) {

  const nameSize = Math.max(
    16,
    Math.min(32, 720 / Math.max(1, nameLength))
  );

  return `<svg
    xmlns="http://www.w3.org/2000/svg"
    width="1200"
    height="600"
    viewBox="0 0 600 300">

    <defs>
      <clipPath id="card">
        <rect
          x="5"
          y="5"
          width="590"
          height="290"
          rx="23"/>
      </clipPath>

      <clipPath id="welcomeAvatar">
        <circle cx="300" cy="89" r="48.5"/>
      </clipPath>
    </defs>

    <g clip-path="url(#card)">

      <rect
        width="600"
        height="300"
        fill="${CARD_BG}"/>

      <path
        d="M0 0H170C95 18 100 65 0 93Z"
        fill="${ACCENT}"/>

      <path
        d="M0 0H115C65 15 65 44 0 56Z"
        fill="#FFFFFF"/>

      <path
        d="M600 300H430C505 282 500 235 600 207Z"
        fill="${ACCENT}"/>

      <path
        d="M600 300H485C535 285 535 256 600 244Z"
        fill="#FFFFFF"/>

      <circle
        cx="300"
        cy="89"
        r="57"
        fill="none"
        stroke="${ACCENT}"
        stroke-opacity="0.2"/>

      <circle
        cx="300"
        cy="89"
        r="50"
        fill="#171717"
        stroke="${ACCENT}"
        stroke-width="3"/>

      ${
        avatar.data
          ? `<image
              href="${avatar.data}"
              x="251.5"
              y="40.5"
              width="97"
              height="97"
              preserveAspectRatio="xMidYMid slice"
              clip-path="url(#welcomeAvatar)"/>`
          : `<circle
              cx="300"
              cy="75"
              r="17"
              fill="${ACCENT}"/>

            <rect
              x="271"
              y="97"
              width="58"
              height="27"
              rx="14"
              fill="${ACCENT}"/>`
      }

      <g
        font-family="Roboto, Noto Sans Arabic, sans-serif"
        font-weight="700"
        text-anchor="middle">

        <text
          x="300"
          y="181"
          font-size="${nameSize}"
          fill="#FFFFFF">${name}</text>

        <text
          x="300"
          y="207"
          font-size="17"
          fill="#999999">@${username}</text>

        <path
          d="M205 225H395"
          stroke="${ACCENT}"
          stroke-opacity="0.25"/>

        <text
          x="300"
          y="251"
          font-size="18"
          fill="${ACCENT}">#${members}</text>

      </g>

    </g>

    <rect
      x="5"
      y="5"
      width="590"
      height="290"
      rx="23"
      fill="none"
      stroke="${ACCENT}"
      stroke-width="2"/>

  </svg>`;
}

// ========================================
// DISCORD API
// ========================================

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const p = url.searchParams;

      const path = url.pathname.replace(/\/+$/, "") || "/";

      // LEADERBOARD ENDPOINT

      if (path === "/leaderboard") {
        return await createLeaderboardResponse(
          request,
          ctx,
          {
            Resvg,
            loadAvatar,
            loadFont,
            escapeXml,
            ensureWasm
          }
        );
      }

      let type;

      if (path === "/welcome") {
        type = "welcome";
      } else if (path === "/" || path === "/rank") {
        type = "rank";
      } else {
        return Response.json(
          {
            error: "Unknown endpoint",
            endpoints: [
              "/",
              "/rank",
              "/welcome",
              "/leaderboard"
            ]
          },
          { status: 404 }
        );
      }

      const nickname = (
        p.get("nickname") ||
        p.get("name") ||
        p.get("username") ||
        "Discord User"
      ).trim() || "Discord User";

      const rawUsername = (
        p.get("username") || "username"
      ).replace(/^@+/, "");

      const shortName = Array.from(nickname)
        .slice(0, 30)
        .join("");

      const name = escapeXml(shortName);

      const username = escapeXml(
        rawUsername.slice(0, 32)
      );

      const level = parseIntSafe(
        p.get("level"), 1
      );

      const xp = parseIntSafe(
        p.get("xp"), 0
      );

      const required = Math.max(
        1,
        parseIntSafe(p.get("required"), 100)
      );

      const members = parseIntSafe(
        p.get("members"), 0
      );

      const progress = Math.min(
        1,
        xp / required
      );

      const percentage = Math.floor(
        progress * 100
      );

      const progressWidth =
        Math.round(700 * progress * 100) / 100;

      const [avatar, englishFont, arabicFont] =
        await Promise.all([
          loadAvatar(p.get("avatar")),
          loadFont("english", ctx),
          loadFont("arabic", ctx)
        ]);

      if (p.get("debug") === "1") {
        return Response.json({
          version: VERSION,
          type,
          nickname,
          username: rawUsername,
          ...(type === "rank"
            ? {
                level,
                xp,
                required,
                percentage
              }
            : { members }),
          avatar: avatar.status,
          fonts: {
            english: englishFont.length,
            arabic: arabicFont.length
          }
        });
      }

      const data = {
        name,
        username,
        level,
        xp,
        required,
        percentage,
        progressWidth,
        members,
        avatar,
        nameLength: Array.from(shortName).length
      };

      const svg =
        type === "welcome"
          ? createWelcomeCard(data)
          : createRankCard(data);

      if (p.get("format") === "svg") {
        return new Response(svg, {
          headers: {
            "Content-Type": "image/svg+xml; charset=utf-8",
            "Cache-Control": "no-store",
            "X-Card-Type": type,
            "X-API-Version": VERSION
          }
        });
      }

      await ensureWasm();

      const renderer = new Resvg(svg, {
        font: {
          fontBuffers: [
            englishFont,
            arabicFont
          ],
          loadSystemFonts: false,
          defaultFontFamily: "Roboto"
        }
      });

      const png = renderer.render().asPng();

      return new Response(png, {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "no-store",
          "X-Avatar-Status": avatar.status,
          "X-Card-Type": type,
          "X-API-Version": VERSION,
          ...(type === "rank"
            ? { "X-Rank-Version": "4.0" }
            : {})
        }
      });

    } catch (error) {
      return Response.json(
        {
          error: "Discord Card Failed",
          details: String(error)
        },
        { status: 500 }
      );
    }
  }
};

// Discord API v6.0
// Rank & Welcome & Leaderboard
// Pastel Gold Edition
// Developed for DartelX