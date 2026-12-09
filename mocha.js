
export const VERSION = "8.1";
export const FONT = "Roboto, Noto Sans Arabic, sans-serif";

export function outframe(h, w = 680) {
  const corners = [
    "translate(0 0)",
    `translate(${w} 0) scale(-1 1)`,
    `translate(0 ${h}) scale(1 -1)`,
    `translate(${w} ${h}) scale(-1 -1)`
  ];

  return `
    <defs>
      <linearGradient id="outerFrame"
        x2="100%" y2="100%">
        <stop stop-color="#E5BEA0"/>
        <stop offset=".5" stop-color="#654536"/>
        <stop offset="1" stop-color="#E5BEA0"/>
      </linearGradient>
    </defs>

    <rect
      x="2" y="2"
      width="${w - 4}"
      height="${h - 4}"
      rx="16"
      fill="none"
      stroke="url(#outerFrame)"
      stroke-width="2"/>

    <rect
      x="8" y="8"
      width="${w - 16}"
      height="${h - 16}"
      rx="12"
      fill="none"
      stroke="#A46A4E"
      stroke-opacity=".3"/>

    ${corners.map(t => `
      <g transform="${t}">
        <path
          d="M2 42V18Q2 2 18 2H54"
          fill="none"
          stroke="#E5BEA0"
          stroke-width="3"/>

        <path
          d="M9 31V18Q9 9 18 9H36"
          fill="none"
          stroke="#A46A4E"
          stroke-width="2"/>
      </g>
    `).join("")}
  `;
}

export function card(h, content, w = 680) {
  const gradients = {
    bg: ["#422B21", "#302019"],
    layer: ["#A46A4E", "#654536"],
    accent: ["#E5BEA0", "#A46A4E"],
    gold: ["#FFE5A5", "#B88A35"],
    silver: ["#E5E7EB", "#8C939F"],
    bronze: ["#E6AD82", "#A3633B"]
  };

  return `
    <svg xmlns="http://www.w3.org/2000/svg"
      width="${w * 2}"
      height="${h * 2}"
      viewBox="0 0 ${w} ${h}">

      <defs>
        ${Object.entries(gradients)
          .map(([id, [a, b]]) => `
            <linearGradient
              id="${id}"
              x2="100%"
              y2="${id === "bg" ? "100%" : "0%"}">
              <stop stop-color="${a}"/>
              <stop offset="1" stop-color="${b}"/>
            </linearGradient>
          `).join("")}

        <radialGradient
          id="glow"
          cx="90%"
          cy="0%"
          r="65%">

          <stop
            stop-color="#A46A4E"
            stop-opacity=".18"/>

          <stop
            offset="1"
            stop-color="#A46A4E"
            stop-opacity="0"/>
        </radialGradient>

        <clipPath id="card">
          <rect
            width="${w}"
            height="${h}"
            rx="18"/>
        </clipPath>
      </defs>

      <g clip-path="url(#card)">
        <rect
          width="${w}"
          height="${h}"
          fill="url(#bg)"/>

        <rect
          width="${w}"
          height="${h}"
          fill="url(#glow)"/>

        <g font-family="${FONT}" fill="#E5BEA0">
          ${content}
        </g>

        ${outframe(h, w)}
      </g>
    </svg>
  `;
}

export function portrait(
  id,
  x,
  y,
  r,
  data,
  stroke = "url(#accent)",
  sw = 2
) {
  return `
    <defs>
      <clipPath id="${id}">
        <circle cx="${x}" cy="${y}" r="${r}"/>
      </clipPath>
    </defs>

    <circle
      cx="${x}"
      cy="${y}"
      r="${r}"
      fill="#654536"/>

    ${
      data
        ? `<image
            href="${data}"
            x="${x - r}"
            y="${y - r}"
            width="${2 * r}"
            height="${2 * r}"
            preserveAspectRatio="xMidYMid slice"
            clip-path="url(#${id})"/>`
        : `<circle
            cx="${x}"
            cy="${y - r * .27}"
            r="${r * .34}"/>

          <path d="
            M${x - r * .65} ${y + r * .65}
            Q${x - r * .65} ${y + r * .13}
            ${x} ${y + r * .13}
            Q${x + r * .65} ${y + r * .13}
            ${x + r * .65} ${y + r * .65}Z"/>`
    }

    <circle
      cx="${x}"
      cy="${y}"
      r="${r}"
      fill="none"
      stroke="${stroke}"
      stroke-width="${sw}"/>
  `;
}

export function squarePortrait(data) {
  return `
    <defs>
      <clipPath id="squareAvatar">
        <rect
          x="24" y="24"
          width="192"
          height="192"
          rx="14"/>
      </clipPath>
    </defs>

    <g clip-path="url(#squareAvatar)">
      <rect
        x="24" y="24"
        width="192"
        height="192"
        fill="#654536"/>

      ${
        data
          ? `<image
              href="${data}"
              x="24"
              y="24"
              width="192"
              height="192"
              preserveAspectRatio="xMidYMid slice"/>`
          : `<circle cx="120" cy="91" r="35"/>
             <path d="M46 216V190Q46 139 120 139Q194 139 194 190V216Z"/>`
      }
    </g>
  `;
}

export function text(x, y, value, size, extra = "") {
  return `
    <text
      x="${x}"
      y="${y}"
      font-size="${size}"
      ${extra}>${value}</text>
  `;
}

export function clipped(id, x, y, w, h, content) {
  return `
    <defs>
      <clipPath id="${id}">
        <rect
          x="${x}"
          y="${y}"
          width="${w}"
          height="${h}"/>
      </clipPath>
    </defs>

    <g clip-path="url(#${id})">
      ${content}
    </g>
  `;
}

export async function render(
  svg,
  p,
  ctx,
  deps,
  type,
  headers = {}
) {
  const h = {
    "Cache-Control": "no-store",
    "X-Card-Type": type,
    "X-API-Version": VERSION,
    ...headers
  };

  if (p.get("format") === "svg") {
    return new Response(svg, {
      headers: {
        ...h,
        "Content-Type": "image/svg+xml; charset=utf-8"
      }
    });
  }

  const fonts = await Promise.all([
    deps.loadFont("english", ctx),
    deps.loadFont("arabic", ctx)
  ]);

  await deps.ensureWasm();

  const png = new deps.Resvg(svg, {
    font: {
      fontBuffers: fonts,
      loadSystemFonts: false,
      defaultFontFamily: "Roboto"
    }
  }).render().asPng();

  return new Response(png, {
    headers: {
      ...h,
      "Content-Type": "image/png"
    }
  });
}

// Mocha Signature UI v8.1
