interface Env {
  ASSETS: Fetcher;
  ROBLOX_OAUTH_CLIENT_ID?: string;
}

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "public, max-age=60",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

async function robloxJson(url: string) {
  const response = await fetch(url, {
    headers: { "User-Agent": "RobloxInWorker/0.1 (public experience browser)" },
  });
  if (!response.ok) {
    return json({ error: "Roblox API request failed", upstreamStatus: response.status }, response.status);
  }
  return new Response(response.body, {
    status: 200,
    headers: { ...JSON_HEADERS, "cache-control": "public, max-age=60" },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/config") {
      return json({
        oauthConfigured: Boolean(env.ROBLOX_OAUTH_CLIENT_ID),
        oauthClientId: env.ROBLOX_OAUTH_CLIENT_ID || null,
      });
    }

    if (url.pathname === "/api/roblox/search") {
      const keyword = (url.searchParams.get("keyword") || "").trim().slice(0, 80);
      if (!keyword) return json({ errors: [{ message: "Enter a search term." }] }, 400);
      const cursor = url.searchParams.get("cursor");
      const endpoint = new URL("https://games.roblox.com/v1/games/list");
      endpoint.searchParams.set("model.keyword", keyword);
      endpoint.searchParams.set("model.maxRows", "24");
      if (cursor) endpoint.searchParams.set("model.cursor", cursor);
      return robloxJson(endpoint.toString());
    }

    const gameMatch = url.pathname.match(/^\/api\/roblox\/games\/(\d+)$/);
    if (gameMatch) {
      return robloxJson(`https://games.roblox.com/v1/games?universeIds=${gameMatch[1]}`);
    }

    const thumbMatch = url.pathname.match(/^\/api\/roblox\/thumbnails\/(\d+)$/);
    if (thumbMatch) {
      const endpoint = new URL("https://thumbnails.roblox.com/v1/games/icons");
      endpoint.searchParams.set("universeIds", thumbMatch[1]);
      endpoint.searchParams.set("size", "512x512");
      endpoint.searchParams.set("format", "Png");
      endpoint.searchParams.set("isCircular", "false");
      return robloxJson(endpoint.toString());
    }

    if (url.pathname === "/api/oauth/token" && request.method === "POST") {
      if (!env.ROBLOX_OAUTH_CLIENT_ID) return json({ error: "Roblox OAuth is not configured yet." }, 503);
      const body = await request.json<{ code?: string; codeVerifier?: string; redirectUri?: string }>();
      if (!body.code || !body.codeVerifier || !body.redirectUri) return json({ error: "Missing OAuth callback data." }, 400);
      const form = new URLSearchParams({
        grant_type: "authorization_code",
        client_id: env.ROBLOX_OAUTH_CLIENT_ID,
        code: body.code,
        code_verifier: body.codeVerifier,
        redirect_uri: body.redirectUri,
      });
      const tokenResponse = await fetch("https://apis.roblox.com/oauth/v1/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: form,
      });
      return new Response(tokenResponse.body, {
        status: tokenResponse.status,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    }

    if (url.pathname === "/api/oauth/userinfo" && request.method === "GET") {
      const auth = request.headers.get("authorization");
      if (!auth?.startsWith("Bearer ")) return json({ error: "Missing access token." }, 401);
      const profile = await fetch("https://apis.roblox.com/oauth/v1/userinfo", {
        headers: { authorization: auth },
      });
      return new Response(profile.body, {
        status: profile.status,
        headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
      });
    }

    if (url.pathname.startsWith("/api/")) return json({ error: "API route not found." }, 404);
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
