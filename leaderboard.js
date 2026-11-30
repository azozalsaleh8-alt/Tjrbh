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
    const level = Number(p.get(`l${i}`));

    if (!name || !Number.isFinite(level)) continue;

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

  const H = 200 + members.length * 62;

  const avatars = await Promise.all(
    members.map(m => loadAvatar(m.avatar))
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
    const y = 108 + i * 62;
    const id = `avatar-${i}`;

    const image = avatars[i].data
      ? `<image
          href="${avatars[i].data}"
          x="21"
          y="${y - 3}"
          width="42"
          height="42"
          preserveAspectRatio="xMidYMid slice"
          clip-path="url(#${id})"/>`
      : `<circle
          cx="42"
          cy="${y + 12}"
          r="7"
          fill="#999999"/>
        <rect
          x="28"
          y="${y + 21}"
          width="28"
          height="12"
          rx="6"
          fill="#999999"/>`;

    return `
      <defs>
        <clipPath id="${id}">
          <circle
            cx="42"
            cy="${y + 18}"
            r="21"/>
        </clipPath>
      </defs>

      <circle
        cx="42"
        cy="${y + 18}"
        r="23"
        fill="#171717"
        stroke="${ACCENT}"
        stroke-width="2.5"/>

      ${image}

      <text
        x="79"
        y="${y + 14}"
        fill="#FFFFFF"
        font-size="18"
        font-weight="700">
        ${shorten(m.name, 14)}
      </text>

      <text
        x="79"
        y="${y + 33}"
        fill="#999999"
        font-size="12">
        @${shorten(m.username.replace(/^@+/, ""), 19)} · #${i + 1}
      </text>

      <text
        x="350"
        y="${y + 24}"
        fill="${ACCENT}"
        font-size="20"
        font-weight="700"
        text-anchor="end">
        Lvl ${m.level}
      </text>

      ${i < members.length - 1
        ? `<line
            x1="20"
            x2="360"
            y1="${y + 49}"
            y2="${y + 49}"
            stroke="#252525"/>`
        : ""}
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
          d="M0 0H170C95 18 100 65 0 93Z"
          fill="${ACCENT}"/>

        <path
          d="M0 0H115C65 15 65 44 0 56Z"
          fill="#FFFFFF"/>

        <path
          d="M380 ${H}H210C285 ${H - 18} 280 ${H - 65} 380 ${H - 93}Z"
          fill="${ACCENT}"/>

        <path
          d="M380 ${H}H265C315 ${H - 15} 315 ${H - 44} 380 ${H - 56}Z"
          fill="#FFFFFF"/>

        <g font-family="Roboto, Noto Sans Arabic, sans-serif">

          <text
            x="190"
            y="55"
            fill="${ACCENT}"
            font-size="25"
            font-weight="700"
            text-anchor="middle">
            Leaderboard
          </text>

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