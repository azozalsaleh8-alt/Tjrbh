
const ACCENT = "#FB923C";
const BG = "#0B0B0B";

const TITLE = ACCENT;
const NAME = "#FFFFFF";
const USERNAME = "#999999";
const LEVEL_LABEL = "#FFFFFF";
const LEVEL_NUMBER = ACCENT;
const RANK_TEXT = BG;
const RANK_BG = ACCENT;
const AVATAR_BORDER = ACCENT;
const ICON_COLOR = ACCENT;

export async function createLeaderboardResponse(request, ctx, deps) {
  const {
    Resvg,
    loadAvatar,
    loadFont,
    escapeXml,
    ensureWasm
  } = deps;

  const p = new URL(request.url).searchParams;
  const members = [];

  // Collect up to 10 members
  for (let i = 1; i <= 10; i++) {
    const name = p.get(`n${i}`);
    const rawLevel = p.get(`l${i}`);
    const level = Number(rawLevel);

    if (
      !name ||
      rawLevel === null ||
      rawLevel.trim() === "" ||
      !Number.isFinite(level)
    ) continue;

    members.push({
      name,
      username: p.get(`u${i}`) || "unknown",
      level: Math.max(0, Math.floor(level)),
      avatar: p.get(`a${i}`) || ""
    });
  }

  if (!members.length) {
    return Response.json(
      { error: "No members found" },
      { status: 400 }
    );
  }

  // Sort members by level
  members.sort((a, b) => b.level - a.level);

  // Layout
  const ROW_START = 76;
  const ROW_HEIGHT = 62;
  const ROW_GAP = 10;
  const ROW_STEP = ROW_HEIGHT + ROW_GAP;

  const H =
    ROW_START +
    members.length * ROW_STEP -
    ROW_GAP +
    28;

  // Load avatars
  const avatars = await Promise.all(
    members.map(async m => {
      try {
        return await loadAvatar(m.avatar);
      } catch {
        return { data: null };
      }
    })
  );

  // Shorten long names
  function shorten(value, max) {
    const chars = Array.from(String(value));

    return escapeXml(
      chars.length > max
        ? chars.slice(0, max - 1).join("") + "…"
        : chars.join("")
    );
  }

  // Filled Trophy SVG
  const trophy = `
    <g
      transform="translate(82 30)"
      stroke="${ICON_COLOR}"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round">

      <path
        d="M7 3H17V10A5 5 0 0 1 7 10Z"
        fill="${ICON_COLOR}"/>

      <path
        d="M7 5H3V8A4 4 0 0 0 7 12
           M17 5H21V8A4 4 0 0 1 17 12
           M12 15V21
           M7 21H17"
        fill="none"/>

    </g>
  `;

  // Generate member rows
  const rows = members.map((m, i) => {
    const y = ROW_START + i * ROW_STEP;
    const cx = 48;
    const cy = y + 27;
    const id = `avatar-${i}`;

    const image = avatars[i]?.data
      ? `<image
          href="${avatars[i].data}"
          x="${cx - 20}"
          y="${cy - 20}"
          width="40"
          height="40"
          preserveAspectRatio="xMidYMid slice"
          clip-path="url(#${id})"/>`
      : `<circle
          cx="${cx}"
          cy="${cy - 7}"
          r="7"
          fill="${USERNAME}"/>

        <rect
          x="${cx - 13}"
          y="${cy + 2}"
          width="26"
          height="12"
          rx="6"
          fill="${USERNAME}"/>`;

    return `
      <defs>
        <clipPath id="${id}">
          <circle
            cx="${cx}"
            cy="${cy}"
            r="20"/>
        </clipPath>

        <clipPath id="text-${i}">
          <rect
            x="83"
            y="${y + 5}"
            width="170"
            height="25"/>
        </clipPath>

        <clipPath id="username-${i}">
          <rect
            x="83"
            y="${y + 30}"
            width="170"
            height="20"/>
        </clipPath>
      </defs>

      <!-- Member border -->
      <rect
        x="16"
        y="${y}"
        width="348"
        height="${ROW_HEIGHT}"
        rx="11"
        fill="none"
        stroke="${ACCENT}"
        stroke-width="0.9"/>

      <!-- Avatar border -->
      <circle
        cx="${cx}"
        cy="${cy}"
        r="21"
        fill="#171717"
        stroke="${AVATAR_BORDER}"
        stroke-width="1.8"/>

      ${image}

      <!-- Rank background -->
      <rect
        x="${cx - 15}"
        y="${y + 43}"
        width="30"
        height="15"
        rx="5"
        fill="${RANK_BG}"/>

      <!-- Rank number -->
      <text
        x="${cx}"
        y="${y + 54}"
        fill="${RANK_TEXT}"
        font-size="10"
        font-weight="700"
        text-anchor="middle">#${i + 1}</text>

      <!-- Display name -->
      <text
        x="83"
        y="${y + 25}"
        fill="${NAME}"
        font-size="18"
        font-weight="700"
        clip-path="url(#text-${i})">${shorten(m.name, 11)}</text>

      <!-- Username -->
      <text
        x="83"
        y="${y + 44}"
        fill="${USERNAME}"
        font-size="12"
        clip-path="url(#username-${i})">@${shorten(m.username.replace(/^@+/, ""), 16)}</text>

      <!-- Level -->
      <text
        x="345"
        y="${y + 36}"
        font-size="20"
        font-weight="700"
        text-anchor="end"><tspan fill="${LEVEL_LABEL}">Lvl </tspan><tspan fill="${LEVEL_NUMBER}">${m.level}</tspan></text>
    `;
  }).join("");

  // Main SVG
  const svg = `
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="760"
      height="${H * 2}"
      viewBox="0 0 380 ${H}">

      <defs>
        <clipPath id="card">
          <rect
            x="2"
            y="2"
            width="376"
            height="${H - 4}"
            rx="12"/>
        </clipPath>
      </defs>

      <g clip-path="url(#card)">

        <!-- Background -->
        <rect
          width="380"
          height="${H}"
          fill="${BG}"/>

        <g font-family="Roboto, Noto Sans Arabic, sans-serif">

          ${trophy}

          <!-- Leaderboard title -->
          <text
            x="205"
            y="52"
            fill="${TITLE}"
            font-size="25"
            font-weight="700"
            text-anchor="middle">Leaderboard</text>

          ${rows}

        </g>

      </g>

      <!-- Outer border -->
      <rect
        x="1.5"
        y="1.5"
        width="377"
        height="${H - 3}"
        rx="12"
        fill="none"
        stroke="${ACCENT}"
        stroke-width="2"/>

    </svg>
  `;

  // SVG response
  if (p.get("format") === "svg") {
    return new Response(svg, {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "no-store"
      }
    });
  }

  // Load fonts
  const fonts = await Promise.all([
    loadFont("english", ctx),
    loadFont("arabic", ctx)
  ]);

  await ensureWasm();

  // Render PNG
  const renderer = new Resvg(svg, {
    font: {
      fontBuffers: fonts,
      loadSystemFonts: false,
      defaultFontFamily: "Roboto"
    }
  });

  const png = renderer.render().asPng();

  return new Response(png, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "no-store",
      "X-Card-Type": "leaderboard"
    }
  });
}
