
export const VERSION = "7.0";
export const FONT = "Roboto, Noto Sans Arabic, sans-serif";

export function card(h, content) {
  return `<svg xmlns="http://www.w3.org/2000/svg"
    width="1360"
    height="${h * 2}"
    viewBox="0 0 680 ${h}">

    <defs>
      <linearGradient id="bg" x2="100%" y2="100%">
        <stop stop-color="#422B21"/>
        <stop offset="1" stop-color="#302019"/>
      </linearGradient>

      <radialGradient id="glow" cx="90%" cy="0%" r="65%">
        <stop stop-color="#A46A4E" stop-opacity=".18"/>
        <stop offset="1" stop-color="#A46A4E" stop-opacity="0"/>
      </radialGradient>

      <linearGradient id="layer" x2="100%" y2="100%">
        <stop stop-color="#A46A4E"/>
        <stop offset="1" stop-color="#654536"/>
      </linearGradient>

      <linearGradient id="accent" x2="100%" y2="100%">
        <stop stop-color="#E5BEA0"/>
        <stop offset="1" stop-color="#A46A4E"/>
      </linearGradient>

      <linearGradient id="gold">
        <stop stop-color="#FFE5A5"/>
        <stop offset="1" stop-color="#B88A35"/>
      </linearGradient>

      <linearGradient id="silver">
        <stop stop-color="#E5E7EB"/>
        <stop offset="1" stop-color="#8C939F"/>
      </linearGradient>

      <linearGradient id="bronze">
        <stop stop-color="#E6AD82"/>
        <stop offset="1" stop-color="#A3633B"/>
      </linearGradient>

      <clipPath id="card">
        <rect width="680" height="${h}" rx="18"/>
      </clipPath>
    </defs>

    <g clip-path="url(#card)">
      <rect width="680" height="${h}" fill="url(#bg)"/>
      <rect width="680" height="${h}" fill="url(#glow)"/>

      <path
        d="M0 0 H225 L115 68 Q100 78 78 78 H0Z"
        fill="#654536"/>

      <path
        d="M0 0 H145 L63 46 Q52 53 35 53 H0Z"
        fill="url(#layer)"/>

      <g transform="translate(0 ${h - 240})">
        <path
          d="M370 240 L432 184 Q447 173 470 173 H527 Q552 173 572 153 L680 65 V240Z"
          fill="#654536"/>

        <path
          d="M456 240 L492 215 Q506 206 530 206 H566 Q589 206 605 190 L680 126 V240Z"
          fill="url(#layer)"/>
      </g>

      <g font-family="${FONT}" fill="#E5BEA0">
        ${content}
      </g>
    </g>
  </svg>`;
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

export function text(x, y, value, size, extra = "") {
  return `<text
    x="${x}"
    y="${y}"
    font-size="${size}"
    ${extra}>${value}</text>`;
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

// DartelX Mocha Luxury
// Borderless Edition v7.0
