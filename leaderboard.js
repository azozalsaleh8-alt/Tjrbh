const ACCENT = "#FFE5A5";
const BG = "#0B0B0B";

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

  members.sort((a, b) => b.level - a.level);

  const ROW_START = 88;
  const ROW_HEIGHT = 58;
  const ROW_GAP = 8;
  const ROW_STEP = ROW_HEIGHT + ROW_GAP;

  const H =
    ROW_START +
    members.length * ROW_STEP -
    ROW_GAP +
    92;

  const avatars = await Promise.all(
    members.map(async m => {
      try {
        return await loadAvatar(m.avatar);
      } catch {
        return { data: null };
      }
    })
  );

  function shorten(value, max) {
    const chars = Array.from(String(value));

    return escapeXml(
      chars.length > max
        ? chars.slice(0, max - 1).join("") + "…"
        : chars.join("")
    );
  }

  const rows = members.map((m, i) => {
    const y = ROW_START + i * ROW_STEP;
    const cx = 48;
    const cy = y + 26;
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
          fill="#999999"/>
        <rect
          x="${cx - 13}"
          y="${cy + 2}"
          width="26"
          height="12"
          rx="6"
          fill="#999999"/>`;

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
            width="139"
            height="25"/>
        </clipPath>

        <clipPath id="username-${i}">
          <rect
            x="83"
            y="${y + 30}"
            width="139"
            height="20"/>
        </clipPath>
      </defs>

      <rect
        x="16"
        y="${y}"
        width="298"
        height="${ROW_HEIGHT}"
        rx="11"
        fill="none"
        stroke="${ACCENT}"
        stroke-width="0.9"/>

      <circle
        cx="${cx}"
        cy="${cy}"
        r="21"
        fill="#171717"
        stroke="${ACCENT}"
        stroke-width="1.8"/>

      ${image}

      <rect
        x="${cx - 15}"
        y="${y + 40}"
        width="30"
        height="15"
        rx="5"
        fill="${ACCENT}"/>

      <text
        x="${cx}"
        y="${y + 51}"
        fill="${BG}"
        font-size="10"
        font-weight="700"
        text-anchor="middle">#${i + 1}</text>

      <text
        x="83"
        y="${y + 24}"
        fill="#FFFFFF"
        font-size="18"
        font-weight="700"
        clip-path="url(#text-${i})">${shorten(m.name, 11)}</text>

      <text
        x="83"
        y="${y + 43}"
        fill="#999999"
        font-size="12"
        clip-path="url(#username-${i})">@${shorten(m.username.replace(/^@+/, ""), 16)}</text>

      <text
        x="296"
        y="${y + 35}"
        fill="${ACCENT}"
        font-size="20"
        font-weight="700"
        text-anchor="end">Lvl ${m.level}</text>
    `;
  }).join("");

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

        <rect
          width="380"
          height="${H}"
          fill="${BG}"/>

        <path
          d="M0 0H145C81 15 85 55 0 79Z"
          fill="${ACCENT}"/>

        <path
          d="M0 0H98C55 13 55 37 0 48Z"
          fill="#FFFFFF"/>

        <g transform="translate(380 ${H}) rotate(180)">

          <path
            d="M0 0H145C81 15 85 55 0 79Z"
            fill="${ACCENT}"/>

          <path
            d="M0 0H98C55 13 55 37 0 48Z"
            fill="#FFFFFF"/>

        </g>

        <g font-family="Roboto, Noto Sans Arabic, sans-serif">

          <text
            x="190"
            y="55"
            fill="${ACCENT}"
            font-size="25"
            font-weight="700"
            text-anchor="middle">Leaderboard</text>

          ${rows}

        </g>

      </g>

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

  if (p.get("format") === "svg") {
    return new Response(svg, {
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "no-store"
      }
    });
  }

  const fonts = await Promise.all([
    loadFont("english", ctx),
    loadFont("arabic", ctx)
  ]);

  await ensureWasm();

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