
import {
  card,
  portrait,
  text,
  render
} from "./mocha.js";

export async function createWheelResponse(request, ctx, deps) {
  const p = new URL(request.url).searchParams;
  const players = [];

  const state = p.get("state") || "waiting";
  const round = Number(p.get("round")) || 0;
  const selected = Number(p.get("selected")) || 0;

  const colors = [
    "#A46A4E",
    "#654536",
    "#89583F",
    "#503327"
  ];

  for (let i = 1; i <= 10; i++) {
    const name = p.get(`n${i}`);

    if (!name) continue;

    players.push({
      slot: i,
      name: deps.escapeXml(
        Array.from(name).slice(0, 12).join("")
      ),
      avatar: p.get(`a${i}`) || ""
    });
  }

  const avatars = await Promise.all(
    players.map(player =>
      deps.loadAvatar(player.avatar)
        .catch(() => ({ data: "" }))
    )
  );

  const cx = 340;
  const cy = 310;
  const radius = 220;
  const count = players.length;

  const bold = 'font-weight="700"';
  const center = 'text-anchor="middle"';

  function point(angle, r) {
    const rad = angle * Math.PI / 180;

    return {
      x: cx + Math.cos(rad) * r,
      y: cy + Math.sin(rad) * r
    };
  }

  const selectedIndex = players.findIndex(
    player => player.slot === selected
  );

  const step = 360 / Math.max(1, count);

  const rotation = selectedIndex >= 0
    ? -(selectedIndex + .5) * step
    : 0;

  let wheel = "";

  if (count === 0) {
    wheel = `
      <circle
        cx="${cx}"
        cy="${cy}"
        r="${radius}"
        fill="#302019"
        stroke="#A46A4E"
        stroke-width="3"/>

      ${text(
        cx, cy - 10,
        "WAITING FOR PLAYERS",
        23,
        `${bold} ${center}`
      )}

      ${text(
        cx, cy + 25,
        "Press Enter Game to join",
        16,
        `${center} fill="#C69C82"`
      )}
    `;
  } else {
    wheel = players.map((player, i) => {
      const start = -90 + i * step + rotation;
      const end = start + step;

      const a = point(start, radius);
      const b = point(end, radius);

      const pos = point(
        start + step / 2,
        count === 1 ? 0 : 145
      );

      const size = count > 6 ? 25 : 34;
      const fill = colors[i % colors.length];

      const shape = count === 1
        ? `<circle
            cx="${cx}"
            cy="${cy}"
            r="${radius}"
            fill="${fill}"/>`
        : `<path
            d="M${cx} ${cy}
            L${a.x} ${a.y}
            A${radius} ${radius}
            0 ${step > 180 ? 1 : 0} 1
            ${b.x} ${b.y} Z"
            fill="${fill}"
            stroke="#E5BEA0"
            stroke-opacity=".65"
            stroke-width="2"/>`;

      return `
        ${shape}

        ${portrait(
          "player-" + i,
          pos.x,
          pos.y - 12,
          size,
          avatars[i]?.data,
          "#E5BEA0",
          2
        )}

        ${text(
          pos.x,
          pos.y + size + 8,
          player.name,
          count > 6 ? 13 : 17,
          `${bold} ${center}`
        )}
      `;
    }).join("");

    wheel += `
      <circle
        cx="${cx}"
        cy="${cy}"
        r="${radius}"
        fill="none"
        stroke="#E5BEA0"
        stroke-width="4"/>

      ${count > 1 ? `
        <circle
          cx="${cx}"
          cy="${cy}"
          r="35"
          fill="#302019"
          stroke="#E5BEA0"
          stroke-width="3"/>

        <path
          d="M326 325 L340 293 L354 325"
          fill="none"
          stroke="url(#accent)"
          stroke-width="7"
          stroke-linecap="round"
          stroke-linejoin="round"/>
      ` : ""}

      <path
        d="M320 72 H360 L340 112 Z"
        fill="#E5BEA0"
        stroke="#302019"
        stroke-width="3"/>
    `;
  }

  let status = "WAITING FOR PLAYERS";
  let subtitle = `${count} / 10 PLAYERS`;

  if (state === "playing") {
    status = `ROUND ${round}`;
    subtitle = `${count} PLAYERS REMAINING`;
  }

  if (state === "eliminated" && selectedIndex >= 0) {
    status = players[selectedIndex].name + " IS ELIMINATED";
    subtitle = `ROUND ${round}`;
  }

  if (state === "cancelled") {
    status = "GAME CANCELLED";
    subtitle = "CREATE A NEW GAME";
  }

  let content = `
    ${text(
      340, 45,
      "Wheel of Fortune",
      30,
      `${bold} ${center}`
    )}

    ${wheel}

    ${text(
      340, 582,
      status,
      25,
      `${bold} ${center}`
    )}

    ${text(
      340, 610,
      subtitle,
      14,
      `${center} fill="#C69C82" letter-spacing="3"`
    )}
  `;

  if (state === "winner" && count === 1) {
    content = `
      ${text(
        340, 65,
        "WINNER",
        35,
        `${bold} ${center} letter-spacing="6"`
      )}

      <circle
        cx="340"
        cy="285"
        r="151"
        fill="none"
        stroke="#A46A4E"
        stroke-width="2"/>

      ${portrait(
        "winner",
        340,
        285,
        135,
        avatars[0]?.data,
        "url(#accent)",
        5
      )}

      ${text(
        340, 495,
        players[0].name,
        38,
        `${bold} ${center}`
      )}

      ${text(
        340, 535,
        "LAST PLAYER STANDING",
        16,
        `${center} fill="#C69C82" letter-spacing="3"`
      )}
    `;
  }

  return render(
    card(640, content),
    p,
    ctx,
    deps,
    "wheel"
  );
}

// DartelX Wheel
// Mocha Luxury Borderless
