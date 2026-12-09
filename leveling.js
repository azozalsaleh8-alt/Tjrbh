
const MAX_LEVEL = 50;
const TEXT_COOLDOWN = 60000;

function required(level) {
  return 100 + 35 * level;
}

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store"
    }
  });
}

function validId(id) {
  return typeof id === "string" &&
    /^\d{17,20}$/.test(id);
}

function calculate(level, xp, gained) {
  level = Math.min(MAX_LEVEL, level);
  xp += gained;

  while (
    level < MAX_LEVEL &&
    xp >= required(level)
  ) {
    xp -= required(level);
    level++;
  }

  if (level === MAX_LEVEL) {
    xp = required(level);
  }

  return {
    level,
    xp,
    required: required(level)
  };
}

export async function handleLeveling(
  request,
  env
) {
  if (!env.DB || !env.API_KEY) {
    return json({
      error: "Missing configuration"
    }, 503);
  }

  if (
    request.headers.get("Authorization") !==
    `Bearer ${env.API_KEY}`
  ) {
    return json({
      error: "Unauthorized"
    }, 401);
  }

  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method === "GET") {
    const guild = url.searchParams.get("guild");
    const user = url.searchParams.get("user");

    if (!validId(guild)) {
      return json({
        error: "Invalid guild ID"
      }, 400);
    }

    if (path === "/xp/leaderboard") {
      const mode =
        url.searchParams.get("mode") === "voice"
          ? "voice"
          : "text";

      const result = await env.DB.prepare(`
        SELECT *
        FROM member_levels
        WHERE guild_id = ?
        ORDER BY
          ${mode}_level DESC,
          ${mode}_xp DESC,
          user_id ASC
        LIMIT 10
      `).bind(guild).all();

      return json({
        mode,
        members: result.results
      });
    }

    if (path === "/xp/rank") {
      if (!validId(user)) {
        return json({
          error: "Invalid user ID"
        }, 400);
      }

      const member = await env.DB.prepare(`
        SELECT *
        FROM member_levels
        WHERE guild_id = ?
          AND user_id = ?
      `).bind(guild, user).first();

      return json(member || {
        guild_id: guild,
        user_id: user,
        text_xp: 0,
        text_level: 0,
        voice_xp: 0,
        voice_level: 0,
        messages: 0,
        voice_seconds: 0
      });
    }

    return json({
      error: "Unknown endpoint"
    }, 404);
  }

  if (request.method !== "POST") {
    return json({
      error: "Method not allowed"
    }, 405);
  }

  if (
    path !== "/xp/text" &&
    path !== "/xp/voice"
  ) {
    return json({
      error: "Unknown endpoint"
    }, 404);
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return json({
      error: "Invalid JSON"
    }, 400);
  }

  const { guild, user } = body || {};

  if (!validId(guild) || !validId(user)) {
    return json({
      error: "Invalid Discord ID"
    }, 400);
  }

  const now = Date.now();

  let seconds = 0;

  if (path === "/xp/voice") {
    seconds = Number(body.seconds);

    if (
      !Number.isInteger(seconds) ||
      seconds < 1 ||
      seconds > 3600
    ) {
      return json({
        error: "Invalid voice duration"
      }, 400);
    }
  }

  await env.DB.prepare(`
    INSERT OR IGNORE INTO member_levels
    (guild_id, user_id)
    VALUES (?, ?)
  `).bind(guild, user).run();

  const textGain =
    5 + Math.floor(Math.random() * 11);

  for (let attempt = 0; attempt < 5; attempt++) {
    const member = await env.DB.prepare(`
      SELECT *
      FROM member_levels
      WHERE guild_id = ?
        AND user_id = ?
    `).bind(guild, user).first();

    if (path === "/xp/text") {
      const eligible =
        now - member.last_message_at >= TEXT_COOLDOWN;

      const gained =
        eligible && member.text_level < MAX_LEVEL
          ? textGain
          : 0;

      const next = calculate(
        member.text_level,
        member.text_xp,
        gained
      );

      const result = await env.DB.prepare(`
        UPDATE member_levels
        SET text_level = ?,
            text_xp = ?,
            messages = messages + 1,
            last_message_at = ?
        WHERE guild_id = ?
          AND user_id = ?
          AND messages = ?
      `).bind(
        next.level,
        next.xp,
        eligible ? now : member.last_message_at,
        guild,
        user,
        member.messages
      ).run();

      if (!result.meta.changes) continue;

      return json({
        success: true,
        mode: "text",
        gained,
        ...next,
        levelUp: next.level > member.text_level
      });
    }

    const total =
      member.voice_seconds + seconds;

    const minutes =
      Math.floor(total / 60) -
      Math.floor(member.voice_seconds / 60);

    const gained =
      member.voice_level < MAX_LEVEL
        ? minutes * 10
        : 0;

    const next = calculate(
      member.voice_level,
      member.voice_xp,
      gained
    );

    const result = await env.DB.prepare(`
      UPDATE member_levels
      SET voice_level = ?,
          voice_xp = ?,
          voice_seconds = ?
      WHERE guild_id = ?
        AND user_id = ?
        AND voice_seconds = ?
    `).bind(
      next.level,
      next.xp,
      total,
      guild,
      user,
      member.voice_seconds
    ).run();

    if (!result.meta.changes) continue;

    return json({
      success: true,
      mode: "voice",
      gained,
      ...next,
      voice_seconds: total,
      levelUp: next.level > member.voice_level
    });
  }

  return json({
    error: "Concurrent update"
  }, 409);
}
