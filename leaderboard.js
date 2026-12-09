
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
      !name?.trim() ||
      raw === null ||
      !raw.trim() ||
      !Number.isFinite(level)
    ) continue;

    members.push({
      name: name.trim(),

      username: (
        p.get(`u${i}`) || "unknown"
      ).replace(/^@+/, ""),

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
    const color = [
      "#FFE5A5",
      "#E5E7EB",
      "#E6AD82"
    ][i] || "#E5BEA0";

    const stroke = [
      "#D4AF37",
      "#BFC5CE",
      "#CD8B56"
    ][i] || "#654536";

    const level = String(m.level);

    return `
      <g transform="translate(24 ${82 + i * 60})">

        <rect
          width="332"
          height="52"
          rx="10"
          fill="#302019"
          stroke="${stroke}"
          stroke-opacity="${i < 3 ? .85 : .5}"/>

        ${text(
          25,
          31,
          "#" + (i + 1),
          14,
          `font-weight="700"
           text-anchor="middle"
           fill="${color}"`
        )}

        ${portrait(
          "av" + i,
          66,
          26,
          19,
          avatars[i].data,
          i < 3 ? stroke : "#A46A4E",
          1
        )}

        ${clipped(
          "nm" + i,
          97,
          2,
          150,
          48,

          text(
            97,
            22,
            short(m.name, 22),
            15,
            `font-weight="700" fill="${color}"`
          ) +

          text(
            97,
            37,
            "@" + short(m.username, 24),
            10,
            'fill="#C69C82"'
          )
        )}

        ${text(
          316,
          18,
          "LEVEL",
          9,
          'text-anchor="end" opacity=".7"'
        )}

        ${text(
          316,
          38,
          deps.escapeXml(level),
          Math.min(21, 100 / level.length),
          `font-weight="700"
           text-anchor="end"
           fill="${color}"`
        )}

      </g>
    `;
  }).join("");

  const body =

    text(
      190,
      43,
      "Leaderboard",
      26,
      'font-weight="700" text-anchor="middle"'
    ) +

    text(
      190,
      62,
      "TOP MEMBERS",
      10,
      `letter-spacing="3"
       text-anchor="middle"
       opacity=".7"`
    ) +

    rows;

  const height = 98 + members.length * 60;

  const svg = card(
    height,
    body,
    380
  );

  return render(
    svg,
    p,
    ctx,
    deps,
    "leaderboard"
  );
}

// Mocha Signature UI v8.1
// Vertical Leaderboard
