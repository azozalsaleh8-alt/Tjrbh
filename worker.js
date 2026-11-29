import { Resvg, initWasm } from "@resvg/resvg-wasm";
import wasm from "@resvg/resvg-wasm/index_bg.wasm?module";

let wasmReady;
let cachedBoldFont = null;

// Rank Card Colors
const THEME_COLOR = "#FFE5A5";
const BACKGROUND_COLOR = "#0B0B0B";

const ALLOWED_AVATAR_HOSTS = new Set([
  "cdn.discordapp.com",
  "media.discordapp.net"
]);

const STATIC_BOLD_FONT_URLS = [
  "https://cdn.jsdelivr.net/npm/@amar-ui-web/core@2.0.0/fonts/Roboto-Bold.ttf",
  "https://cdn.jsdelivr.net/npm/pdfmake@0.2.7/fonts/Roboto/roboto-bold.ttf"
];

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 3;

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&apos;"
  }[char]));
}

function parsePositiveInt(raw, fallback) {
  if (raw === null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n)
    ? Math.max(0, Math.floor(n))
    : fallback;
}

function bytesToBase64(bytes) {
  const chunkSize = 0x8000;
  const chunks = [];

  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(
      String.fromCharCode.apply(
        null,
        bytes.subarray(i, i + chunkSize)
      )
    );
  }

  return btoa(chunks.join(""));
}

function detectImageMime(bytes) {
  if (bytes.length < 12) return null;

  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "image/png";
  }

  if (
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return "image/jpeg";
  }

  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }

  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46
  ) {
    return "image/gif";
  }

  return null;
}

function isValidTrueTypeFont(bytes) {
  if (bytes.length < 12) return false;

  const isTtf =
    bytes[0] === 0x00 &&
    bytes[1] === 0x01 &&
    bytes[2] === 0x00 &&
    bytes[3] === 0x00;

  const isOtf =
    bytes[0] === 0x4f &&
    bytes[1] === 0x54 &&
    bytes[2] === 0x54 &&
    bytes[3] === 0x4f;

  return isTtf || isOtf;
}

async function loadBoldFont(ctx) {
  if (cachedBoldFont) {
    return {
      buffer: cachedBoldFont,
      source: "memory-cache"
    };
  }

  const cache = caches.default;

  const cacheKey = new Request(
    "https://font-cache.internal/roboto-bold-700.ttf"
  );

  const edgeCached = await cache.match(cacheKey);

  if (edgeCached) {
    const bytes = new Uint8Array(
      await edgeCached.arrayBuffer()
    );

    if (isValidTrueTypeFont(bytes)) {
      cachedBoldFont = bytes;

      return {
        buffer: cachedBoldFont,
        source: "edge-cache"
      };
    }
  }

  let lastError = "No font URLs succeeded";

  for (const fontUrl of STATIC_BOLD_FONT_URLS) {
    try {
      const res = await fetch(fontUrl, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; DiscordRankCardBot/2.1)"
        }
      });

      if (!res.ok) {
        lastError = `HTTP ${res.status} from ${fontUrl}`;
        continue;
      }

      const bytes = new Uint8Array(
        await res.arrayBuffer()
      );

      if (!isValidTrueTypeFont(bytes)) {
        lastError = `Invalid TTF header from ${fontUrl}`;
        continue;
      }

      cachedBoldFont = bytes;

      const cacheResponse = new Response(bytes, {
        headers: {
          "Content-Type": "font/ttf",
          "Cache-Control":
            "public, max-age=31536000, immutable"
        }
      });

      if (ctx && typeof ctx.waitUntil === "function") {
        ctx.waitUntil(
          cache.put(cacheKey, cacheResponse)
        );
      }

      return {
        buffer: cachedBoldFont,
        source: "network"
      };

    } catch (err) {
      lastError = String(err);
    }
  }

  throw new Error(
    `Bold font loading failed: ${lastError}`
  );
}

function normalizeDiscordAvatarUrl(rawInput) {
  if (!rawInput) {
    return {
      ok: false,
      status: "missing",
      reason: "No avatar parameter provided"
    };
  }

  const cleaned = String(rawInput)
    .trim()
    .replace(/^<|>$/g, "");

  if (!cleaned) {
    return {
      ok: false,
      status: "missing",
      reason: "Empty avatar parameter"
    };
  }

  let parsed;

  try {
    parsed = new URL(cleaned);
  } catch {
    return {
      ok: false,
      status: "invalid-url",
      reason: "Malformed avatar URL",
      input: cleaned
    };
  }

  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      status: "blocked-protocol",
      reason: `Unsupported protocol: ${parsed.protocol}`,
      input: cleaned
    };
  }

  if (!ALLOWED_AVATAR_HOSTS.has(parsed.hostname)) {
    return {
      ok: false,
      status: "blocked-host",
      reason: `Host not allowed: ${parsed.hostname}`,
      input: cleaned
    };
  }

  const isDefaultEmbedAvatar =
    /^\/embed\/avatars\/\d+\.png$/i.test(
      parsed.pathname
    );

  if (isDefaultEmbedAvatar) {
    parsed.search = "";
  } else {
    parsed.pathname = parsed.pathname.replace(
      /\.(gif|webp|jpe?g)$/i,
      ".png"
    );

    parsed.searchParams.delete("format");
    parsed.searchParams.delete("quality");
    parsed.searchParams.set("size", "256");
  }

  return {
    ok: true,
    url: parsed,
    input: cleaned
  };
}

async function fetchDiscordAvatar(rawInput) {
  const normalized =
    normalizeDiscordAvatarUrl(rawInput);

  if (!normalized.ok) {
    return {
      dataUri: "",
      status: normalized.status,
      reason: normalized.reason,
      input: normalized.input || "",
      normalizedUrl: ""
    };
  }

  let currentUrl = normalized.url;

  try {
    let response = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      response = await fetch(
        currentUrl.toString(),
        {
          method: "GET",
          redirect: "manual",
          headers: {
            "User-Agent":
              "Mozilla/5.0 (compatible; DiscordRankCardBot/2.1; +https://discord.com)",
            "Accept":
              "image/png,image/webp,image/jpeg,image/*;q=0.8"
          }
        }
      );

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get("location")
      ) {
        if (hop === MAX_REDIRECTS) {
          return {
            dataUri: "",
            status: "too-many-redirects",
            reason: "Exceeded maximum safe redirects",
            input: normalized.input,
            normalizedUrl: currentUrl.toString()
          };
        }

        const nextUrl = new URL(
          response.headers.get("location"),
          currentUrl
        );

        if (
          nextUrl.protocol !== "https:" ||
          !ALLOWED_AVATAR_HOSTS.has(nextUrl.hostname)
        ) {
          return {
            dataUri: "",
            status: "blocked-redirect",
            reason: `Blocked redirect target: ${nextUrl.hostname}`,
            input: normalized.input,
            normalizedUrl: currentUrl.toString()
          };
        }

        currentUrl = nextUrl;
        continue;
      }

      break;
    }

    if (!response || !response.ok) {
      const code = response ? response.status : 0;

      return {
        dataUri: "",
        status: `http-${code}`,
        reason: `Discord CDN returned HTTP ${code}`,
        input: normalized.input,
        normalizedUrl: currentUrl.toString()
      };
    }

    const bytes = new Uint8Array(
      await response.arrayBuffer()
    );

    if (bytes.length === 0) {
      return {
        dataUri: "",
        status: "empty-body",
        reason: "Avatar response body was empty",
        input: normalized.input,
        normalizedUrl: currentUrl.toString()
      };
    }

    if (bytes.length > MAX_AVATAR_BYTES) {
      return {
        dataUri: "",
        status: "too-large",
        reason: `Avatar exceeds 2MB (${bytes.length} bytes)`,
        input: normalized.input,
        normalizedUrl: currentUrl.toString()
      };
    }

    const mimeType = detectImageMime(bytes);

    if (!mimeType) {
      return {
        dataUri: "",
        status: "invalid-image",
        reason: `Response is not a valid image (Content-Type: ${
          response.headers.get("content-type") || "unknown"
        })`,
        input: normalized.input,
        normalizedUrl: currentUrl.toString()
      };
    }

    const base64 = bytesToBase64(bytes);

    return {
      dataUri: `data:${mimeType};base64,${base64}`,
      status: "ok",
      reason: "Avatar loaded successfully",
      input: normalized.input,
      normalizedUrl: currentUrl.toString(),
      mimeType,
      byteLength: bytes.length
    };

  } catch (err) {
    return {
      dataUri: "",
      status: "fetch-error",
      reason: err instanceof Error
        ? err.message
        : String(err),
      input: normalized.input,
      normalizedUrl: currentUrl.toString()
    };
  }
}

export default {
  async fetch(request, env, ctx) {
    const reqUrl = new URL(request.url);
    const p = reqUrl.searchParams;

    const rawName = (
      p.get("name") || "Discord User"
    ).slice(0, 30);

    const rawUsername = (
      p.get("username") || "username"
    ).replace(/^@+/, "").slice(0, 32);

    const name = escapeXml(rawName);
    const username = escapeXml(rawUsername);

    const level = parsePositiveInt(
      p.get("level"), 3
    );

    const xp = parsePositiveInt(
      p.get("xp"), 168
    );

    const required = Math.max(
      1,
      parsePositiveInt(p.get("required"), 295)
    );

    const rank = parsePositiveInt(
      p.get("rank"), 6
    );

    const progressWidth =
      Math.round(
        700 * Math.min(1, xp / required) * 100
      ) / 100;

    const format = (
      p.get("format") || "png"
    ).toLowerCase();

    const isDebug = p.get("debug") === "1";

    const avatarResult = await fetchDiscordAvatar(
      p.get("avatar")
    );

    if (isDebug) {
      let fontDiag = {
        status: "skipped-for-svg"
      };

      if (format !== "svg") {
        try {
          const f = await loadBoldFont(ctx);

          fontDiag = {
            status: "ok",
            source: f.source,
            byteLength: f.buffer.length
          };

        } catch (err) {
          fontDiag = {
            status: "error",
            reason: String(err)
          };
        }
      }

      return new Response(
        JSON.stringify(
          {
            ok: avatarResult.status === "ok",
            avatar: {
              status: avatarResult.status,
              reason: avatarResult.reason,
              input: avatarResult.input,
              normalizedUrl:
                avatarResult.normalizedUrl,
              mimeType:
                avatarResult.mimeType || null,
              byteLength:
                avatarResult.byteLength || 0
            },
            font: fontDiag,
            params: {
              name: rawName,
              username: rawUsername,
              level,
              xp,
              required,
              rank,
              format
            }
          },
          null,
          2
        ),
        {
          headers: {
            "Content-Type":
              "application/json; charset=utf-8",
            "Cache-Control": "no-store"
          }
        }
      );
    }

    const svg = `<svg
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
        x="2"
        y="2"
        width="996"
        height="316"
        rx="28"
        fill="${BACKGROUND_COLOR}"
        stroke="${THEME_COLOR}"
        stroke-width="3"/>

      <circle
        cx="135"
        cy="160"
        r="90"
        fill="#171717"
        stroke="${THEME_COLOR}"
        stroke-width="5"/>

      ${
        avatarResult.dataUri
          ? `<image
              href="${avatarResult.dataUri}"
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
              fill="${THEME_COLOR}"/>

            <rect
              x="85"
              y="175"
              width="100"
              height="45"
              rx="23"
              fill="${THEME_COLOR}"/>`
      }

      <g
        font-family="Roboto, sans-serif"
        font-weight="700">

        <text
          x="260"
          y="75"
          font-size="36"
          fill="#FFFFFF">${name}</text>

        <text
          x="260"
          y="110"
          font-size="21"
          fill="#999999">@${username}</text>

        <text
          x="785"
          y="155"
          font-size="17"
          fill="#AAAAAA"
          text-anchor="middle">RANK</text>

        <text
          x="785"
          y="193"
          font-size="36"
          fill="${THEME_COLOR}"
          text-anchor="middle">#${rank}</text>

        <text
          x="920"
          y="155"
          font-size="17"
          fill="#AAAAAA"
          text-anchor="middle">LEVEL</text>

        <text
          x="920"
          y="193"
          font-size="36"
          fill="${THEME_COLOR}"
          text-anchor="middle">${level}</text>

        <rect
          x="260"
          y="220"
          width="700"
          height="36"
          rx="18"
          fill="#292929"/>

        <rect
          x="260"
          y="220"
          width="${progressWidth}"
          height="36"
          rx="18"
          fill="${THEME_COLOR}"/>

        <text
          x="610"
          y="244"
          font-size="18"
          fill="#FFFFFF"
          text-anchor="middle">${xp} / ${required} XP</text>

        <text
          x="610"
          y="244"
          font-size="18"
          fill="#0B0B0B"
          text-anchor="middle"
          clip-path="url(#progress)">${xp} / ${required} XP</text>

      </g>

    </svg>`;

    if (format === "svg") {
      return new Response(svg, {
        headers: {
          "Content-Type":
            "image/svg+xml; charset=utf-8",
          "Cache-Control": "no-store",
          "X-Avatar-Status": avatarResult.status,
          "X-Avatar-Reason": avatarResult.reason
        }
      });
    }

    try {
      wasmReady ??= initWasm(wasm);
      await wasmReady;

      const fontResult = await loadBoldFont(ctx);

      const renderer = new Resvg(svg, {
        font: {
          fontBuffers: [fontResult.buffer],
          loadSystemFonts: false,
          defaultFontFamily: "Roboto"
        }
      });

      const pngBuffer = renderer.render().asPng();

      return new Response(pngBuffer, {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "no-store",
          "X-Avatar-Status": avatarResult.status,
          "X-Avatar-Reason": avatarResult.reason,
          "X-Font-Source": fontResult.source
        }
      });

    } catch (error) {
      return new Response(
        JSON.stringify(
          {
            error: "PNG Render Failed",
            details: error instanceof Error
              ? error.message
              : String(error),
            avatarStatus: avatarResult.status,
            avatarReason: avatarResult.reason
          },
          null,
          2
        ),
        {
          status: 500,
          headers: {
            "Content-Type":
              "application/json; charset=utf-8",
            "Cache-Control": "no-store"
          }
        }
      );
    }
  }
};

// Rank API v2.2
// Pastel Gold Edition