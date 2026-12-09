
import { Resvg, initWasm } from "@resvg/resvg-wasm";
import wasm from "@resvg/resvg-wasm/index_bg.wasm?module";

import { createLeaderboardResponse } from "./leaderboard.js";
import { createWheelResponse } from "./wheel.js";
import { handleLeveling } from "./leveling.js";

import {
  VERSION,
  card,
  portrait,
  squarePortrait,
  text,
  clipped,
  render
} from "./mocha.js";

let wasmReady;

const fontCache = new Map();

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

async function ensureWasm() {
  wasmReady ??= initWasm(wasm);
  await wasmReady;
}

function escapeXml(v) {
  return String(v).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&apos;"
  }[c]));
}

function num(v, f) {
  return v === null ||
    !String(v).trim() ||
    !Number.isFinite(Number(v))
      ? f
      : Math.max(0, Math.floor(Number(v)));
}

function validFont(b) {
  return b.length >= 12 && (
    (
      b[0] === 0 &&
      b[1] === 1 &&
      b[2] === 0 &&
      b[3] === 0
    ) ||
    (
      b[0] === 79 &&
      b[1] === 84 &&
      b[2] === 84 &&
      b[3] === 79
    )
  );
}

async function loadFont(type, ctx) {
  if (fontCache.has(type)) {
    return fontCache.get(type);
  }

  const cache = caches.default;

  const key = new Request(
    `https://font-cache.internal/rank-v3-${type}.ttf`
  );

  const cached = await cache.match(key);

  if (cached) {
    const b = new Uint8Array(
      await cached.arrayBuffer()
    );

    if (validFont(b)) {
      fontCache.set(type, b);
      return b;
    }
  }

  for (const url of FONT_URLS[type]) {
    try {
      const r = await fetch(url);

      if (!r.ok) continue;

      const b = new Uint8Array(
        await r.arrayBuffer()
      );

      if (!validFont(b)) continue;

      fontCache.set(type, b);

      if (ctx?.waitUntil) {
        ctx.waitUntil(
          cache.put(
            key,
            new Response(b, {
              headers: {
                "Content-Type": "font/ttf",
                "Cache-Control":
                  "public, max-age=31536000"
              }
            })
          )
        );
      }

      return b;
    } catch {}
  }

  throw Error(`Unable to load ${type} font`);
}

const hosts = new Set([
  "cdn.discordapp.com",
  "media.discordapp.net"
]);

function allowed(u) {
  return u.protocol === "https:" &&
    hosts.has(u.hostname) &&
    !u.username &&
    !u.password;
}

function mime(b) {
  if (b.length < 12) return null;

  if (
    b[0] === 137 &&
    b[1] === 80 &&
    b[2] === 78 &&
    b[3] === 71
  ) return "image/png";

  if (
    b[0] === 255 &&
    b[1] === 216 &&
    b[2] === 255
  ) return "image/jpeg";

  if (
    b[0] === 82 &&
    b[1] === 73 &&
    b[2] === 70 &&
    b[3] === 70 &&
    b[8] === 87 &&
    b[9] === 69 &&
    b[10] === 66 &&
    b[11] === 80
  ) return "image/webp";

  return null;
}

async function loadAvatar(raw) {
  const fail = status => ({
    data: "",
    status
  });

  if (!raw) return fail("missing");

  try {
    let u = new URL(
      raw.trim().replace(/^<|>$/g, "")
    );

    if (!allowed(u)) {
      return fail("blocked");
    }

    if (
      /^\/embed\/avatars\/\d+\.png$/i.test(
        u.pathname
      )
    ) {
      u.search = "";
    } else {
      u.pathname = u.pathname.replace(
        /\.(gif|webp|jpe?g)$/i,
        ".png"
      );

      u.searchParams.delete("format");
      u.searchParams.delete("quality");
      u.searchParams.set("size", "256");
    }

    let r;

    for (let i = 0; i <= 3; i++) {
      r = await fetch(u.toString(), {
        redirect: "manual",
        headers: {
          Accept: "image/png,image/jpeg,image/webp"
        }
      });

      if (
        r.status >= 300 &&
        r.status < 400 &&
        r.headers.get("location")
      ) {
        if (i === 3) {
          return fail("fetch-error");
        }

        u = new URL(
          r.headers.get("location"),
          u
        );

        if (!allowed(u)) {
          return fail("blocked");
        }

        continue;
      }

      break;
    }

    if (!r?.ok) {
      return fail("http-error");
    }

    const b = new Uint8Array(
      await r.arrayBuffer()
    );

    if (!b.length || b.length > 2097152) {
      return fail("invalid-size");
    }

    const m = mime(b);

    if (!m) {
      return fail("invalid-image");
    }

    const chunks = [];

    for (let i = 0; i < b.length; i += 32768) {
      chunks.push(
        String.fromCharCode(
          ...b.subarray(i, i + 32768)
        )
      );
    }

    return {
      data: `data:${m};base64,${btoa(chunks.join(""))}`,
      status: "ok"
    };

  } catch {
    return fail("fetch-error");
  }
}

const deps = {
  Resvg,
  loadAvatar,
  loadFont,
  escapeXml,
  ensureWasm
};

const bold = 'font-weight="700"';
const muted = 'fill="#C69C82"';

// ========================================
// RANK CARD
// ========================================

function rankCard(d) {
  return card(240, `

    ${squarePortrait(d.avatar.data)}

    ${text(
      244,
      55,
      "MEMBER PROFILE",
      11,
      `${muted} letter-spacing="3"`
    )}

    ${clipped(
      "names",
      244,
      65,
      290,
      55,

      text(244, 90, d.name, 28, bold) +

      text(
        244,
        111,
        "@" + d.username,
        13,
        muted
      )
    )}

    ${text(
      644,
      55,
      "LEVEL",
      11,
      'text-anchor="end"'
    )}

    ${text(
      644,
      100,
      d.level,
      46,
      `${bold} text-anchor="end"`
    )}

    <path
      d="M244 132H644"
      stroke="#654536"/>

    ${text(
      244,
      155,
      "EXPERIENCE",
      12
    )}

    ${text(
      644,
      155,
      `${d.xp} / ${d.required} XP`,
      12,
      'text-anchor="end"'
    )}

    <rect
      x="244"
      y="168"
      width="400"
      height="12"
      rx="6"
      fill="#211611"/>

    ${
      d.progress > 0
        ? `<rect
            x="244"
            y="168"
            width="${400 * d.progress}"
            height="12"
            rx="${Math.min(6, 200 * d.progress)}"
            fill="url(#accent)"/>`
        : ""
    }

    ${text(
      644,
      201,
      d.percentage + "%",
      12,
      `${muted} text-anchor="end"`
    )}

  `);
}

// ========================================
// WELCOME CARD
// ========================================

function welcomeCard(d) {
  return card(300, `

    ${text(
      340,
      39,
      "WELCOME",
      13,
      'text-anchor="middle" letter-spacing="6"'
    )}

    <circle
      cx="340"
      cy="114"
      r="56"
      fill="#302019"
      stroke="#A46A4E"
      stroke-width="2"/>

    ${portrait(
      "avatar",
      340,
      114,
      48,
      d.avatar.data,
      "none"
    )}

    ${clipped(
      "names",
      36,
      174,
      608,
      60,

      text(
        340,
        205,
        d.name,
        32,
        `${bold} text-anchor="middle"`
      ) +

      text(
        340,
        227,
        "@" + d.username,
        14,
        `${muted} text-anchor="middle"`
      )
    )}

    <path
      d="M220 257H280M400 257H460"
      stroke="#A46A4E"/>

    ${text(
      340,
      261,
      "MEMBER #" + d.members,
      12,
      'text-anchor="middle" letter-spacing="1"'
    )}

  `);
}

// ========================================
// MAIN WORKER
// ========================================

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      const p = url.searchParams;

      const path =
        url.pathname.replace(/\/+$/, "") || "/";

      // ==================================
      // LEVELING SYSTEM
      // ==================================

      if (path.startsWith("/xp/")) {
        return await handleLeveling(
          request,
          env
        );
      }

      // ==================================
      // HEALTH CHECK
      // ==================================

      if (path === "/health") {
        return Response.json({
          status: "online",
          version: VERSION,
          database: Boolean(env.DB),
          secured: Boolean(env.API_KEY)
        }, {
          headers: {
            "Cache-Control": "no-store"
          }
        });
      }

      // ==================================
      // WHEEL
      // ==================================

      if (path === "/wheel") {
        return await createWheelResponse(
          request,
          ctx,
          deps
        );
      }

      // ==================================
      // LEADERBOARD
      // ==================================

      if (path === "/leaderboard") {
        return await createLeaderboardResponse(
          request,
          ctx,
          deps
        );
      }

      // ==================================
      // RANK & WELCOME
      // ==================================

      const type =
        path === "/welcome"
          ? "welcome"
          : path === "/" || path === "/rank"
            ? "rank"
            : null;

      if (!type) {
        return Response.json({
          error: "Unknown endpoint",
          endpoints: [
            "/rank",
            "/welcome",
            "/leaderboard",
            "/wheel",
            "/health",
            "/xp/text",
            "/xp/voice",
            "/xp/rank",
            "/xp/leaderboard"
          ]
        }, {
          status: 404
        });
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

      const short = Array.from(nickname)
        .slice(0, 30)
        .join("");

      const level = num(
        p.get("level"), 1
      );

      const xp = num(
        p.get("xp"), 0
      );

      const required = Math.max(
        1,
        num(p.get("required"), 100)
      );

      const members = num(
        p.get("members"), 0
      );

      const rank = num(
        p.get("rank"), 0
      );

      const progress = Math.min(
        1,
        xp / required
      );

      const percentage = Math.floor(
        progress * 100
      );

      const avatar = await loadAvatar(
        p.get("avatar")
      );

      if (p.get("debug") === "1") {
        const [english, arabic] =
          await Promise.all([
            loadFont("english", ctx),
            loadFont("arabic", ctx)
          ]);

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
                rank,
                percentage
              }
            : { members }),

          avatar: avatar.status,

          fonts: {
            english: english.length,
            arabic: arabic.length
          }
        });
      }

      const d = {
        name: escapeXml(short),

        username: escapeXml(
          Array.from(rawUsername)
            .slice(0, 32)
            .join("")
        ),

        nameLength: Array.from(short).length,
        level,
        xp,
        required,
        members,
        rank,
        progress,
        percentage,
        avatar
      };

      const svg =
        type === "rank"
          ? rankCard(d)
          : welcomeCard(d);

      return await render(
        svg,
        p,
        ctx,
        deps,
        type,
        {
          "X-Avatar-Status": avatar.status,

          ...(type === "rank"
            ? { "X-Rank-Version": VERSION }
            : {})
        }
      );

    } catch (error) {
      console.error(error);

      return Response.json({
        error: "Internal server error"
      }, {
        status: 500
      });
    }
  }
};

// DartelX API
// Mocha Signature v8.1
// Text & Voice Leveling
// Cloudflare D1 Integration
