
import {
  card,
  portrait,
  text,
  clipped,
  render
} from "./mocha.js";

export async function createLeaderboardResponse(
  request,
  ctx,
  deps
) {
  const p = new URL(request.url).searchParams;
  const members = [];

  for (let i = 1; i <= 10; i++) {
    const name = p.get(`n${i}`);
    const raw = p.get(`l${i}`);
    const level = Number(raw);

    if (
      !name ||
      raw === null ||
      !raw.trim() ||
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

  const avatars = await Promise.all(
    members.map(m =>
      deps.loadAvatar(m.avatar)
        .catch(() => ({ data: "" }))
    )
  );

  const short = (s, n) => {
    const a = Array.from(s);

    return deps.escapeXml(
      a.length > n
        ? a.slice(0, n - 1).join("") + "…"
        : s
    );
  };

  const rows = members.map((m, i) => {
    const medal = [
      "gold",
      "silver",
      "bronze"
    ][i];

    const color = [
      "#FFE5A5",
      "#E5E7EB",
      "#E6AD82"
    ][i] || "#E5BEA0";

    const stroke = [
      "#D4AF37",
      "#BFC5CE",
      "#CD8B56"
    ][i] || "#A46A4E";

    return `
      <g transform="translate(26 ${84 + i * 58})">

        <rect
          width="628"
          height="50"
          rx="12"
          fill="${i < 3 || i % 2 ? "#302019" : "#38251C"}"
          stroke="${stroke}"
          stroke-opacity="${i < 3 ? .9 : .45}"
          stroke-width="${i < 3 ? 1.5 : 1}"/>

        ${portrait(
          "av" + i,
          30,
          25,
          18,
          avatars[i].data,
          stroke,
          1.5
        )}

        ${clipped(
          "nm" + i,
          65,
          2,
          380,
          46,

          text(
            65,
            22,
            short(m.name, 30),
            16,
            `font-weight="700" fill="${color}"`
          ) +

          text(
            65,
            37,
            "@" + short(
              m.username.replace(/^@+/, ""),
              32
            ),
            11,
            'fill="#C69C82"'
          )
        )}

        ${text(
          512,
          30,
          "LEVEL",
          12,
          'text-anchor="end"'
        )}

        ${text(
          556,
          32,
          m.level,
          23,
          `text-anchor="end"
           font-weight="700"
           fill="${color}"`
        )}

        <rect
          x="574"
          y="10"
          width="40"
          height="30"
          rx="8"
          fill="${medal
            ? `url(#${medal})`
            : "#654536"}"/>

        ${text(
          594,
          30,
          "#" + (i + 1),
          13,
          `text-anchor="middle"
           font-weight="700"
           fill="${medal
             ? "#302019"
             : "#E5BEA0"}"`
        )}

      </g>
    `;
  }).join("");

  const svg = card(
    108 + members.length * 58,

    text(
      340,
      44,
      "Leaderboard",
      29,
      'text-anchor="middle" font-weight="700"'
    ) +

    text(
      340,
      64,
      "TOP MEMBERS",
      11,
      'text-anchor="middle" letter-spacing="3" fill="#C69C82"'
    ) +

    rows
  );

  return render(
    svg,
    p,
    ctx,
    deps,
    "leaderboard"
  );
}

// DartelX Leaderboard
// Mocha Luxury Borderless v7.0
