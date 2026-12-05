const $ = (s) => document.querySelector(s);
const pages = ["home","discover","continue","profile","settings","game"];
let accessToken = null;
let currentGame = null;
let toastTimer;

function toast(message) {
  const el = $("#toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("show"), 2800);
}
function navigate(page) {
  if (!pages.includes(page)) page = "home";
  document.querySelectorAll(".page").forEach(p => p.classList.toggle("active", p.id === "page-" + page));
  document.querySelectorAll("[data-page]").forEach(a => a.classList.toggle("active", a.dataset.page === page));

  if (location.hash !== "#" + page) history.replaceState(null, "", "#" + page);
}
function esc(value="") { return String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
async function api(path, options={}) {
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.errors?.[0]?.message || data.error || "Request failed");
  return data;
}

async function checkConfig() {
  try {
    const config = await api("/api/config");
    $("#oauth-status").textContent = config.oauthConfigured ? "OAuth client ID is configured." : "Add ROBLOX_OAUTH_CLIENT_ID in Worker settings to enable sign-in.";
    $("#oauth-badge").textContent = config.oauthConfigured ? "Configured" : "Needs setup";
    $("#oauth-badge").classList.toggle("pending", !config.oauthConfigured);
  } catch { $("#oauth-status").textContent = "Could not check Worker configuration."; }
}

function randomString(length=64) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return [...bytes].map(b => chars[b % chars.length]).join("");
}
function base64url(bytes) {
  return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
async function signIn() {
  const config = await api("/api/config");
  if (!config.oauthConfigured) {
    toast("OAuth needs a client ID from Roblox Creator Dashboard first.");
    navigate("settings"); return;
  }
  const verifier = randomString(64);
  const challenge = base64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const state = randomString(32);
  sessionStorage.setItem("oauth_verifier", verifier);
  sessionStorage.setItem("oauth_state", state);
  const redirectUri = location.origin + "/";
  const params = new URLSearchParams({
    client_id: config.oauthClientId, redirect_uri: redirectUri, scope: "openid profile",
    response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state
  });
  location.href = "https://apis.roblox.com/oauth/v1/authorize?" + params;
}
async function handleOAuthCallback() {
  const params = new URLSearchParams(location.search);
  const code = params.get("code");
  if (!code) return;
  const state = params.get("state");
  const expectedState = sessionStorage.getItem("oauth_state");
  const verifier = sessionStorage.getItem("oauth_verifier");
  history.replaceState(null, "", "/");
  sessionStorage.removeItem("oauth_state"); sessionStorage.removeItem("oauth_verifier");
  if (!state || state !== expectedState || !verifier) { toast("Sign-in verification failed. Please try again."); return; }
  try {
    const token = await api("/api/oauth/token", {
      method: "POST", headers: {"content-type":"application/json"},
      body: JSON.stringify({ code, codeVerifier: verifier, redirectUri: location.origin + "/" })
    });
    accessToken = token.access_token;
    const profile = await api("/api/oauth/userinfo", { headers: { authorization: "Bearer " + accessToken } });
    const displayName = profile.preferred_username || profile.name || "Connected";
    $("#account-label").textContent = displayName;
    $("#side-name").textContent = displayName;
    ["#avatar", "#side-avatar", "#greeting-avatar"].forEach(sel => { $(sel).textContent = displayName.slice(0,1).toUpperCase(); });
    $("#avatar").textContent = (profile.preferred_username || profile.name || "R").slice(0,1).toUpperCase();
    $("#profile-panel").innerHTML = `<div class="avatar large">${esc((profile.preferred_username || profile.name || "R").slice(0,1).toUpperCase())}</div><div><h2>${esc(profile.name || profile.preferred_username || "Roblox user")}</h2><p>@${esc(profile.preferred_username || "Roblox account")} · Connected for this session</p><button class="secondary-button" id="signout">Disconnect</button></div>`;
    $("#signout").addEventListener("click", () => { accessToken = null; location.reload(); });
    toast("Roblox account connected.");
  } catch (error) { toast("Sign-in failed: " + error.message); }
}

function renderHomeGames(games) {
  const target = $("#home-game-grid");
  if (!target || !games.length) return;
  target.innerHTML = games.slice(0,12).map(game => {
    const id = game.universeId || game.id;
    const image = game.thumbnailUrl || game.imageUrl || "";
    return `<article class="home-game-card" data-home-game="${esc(id)}"><img src="${esc(image)}" alt="" loading="lazy"><h3>${esc(game.name || "Untitled experience")}</h3><p>${formatNumber(game.playerCount || game.playing)} playing</p></article>`;
  }).join("");
  target.querySelectorAll("[data-home-game]").forEach(card => card.addEventListener("click", () => openGame(card.dataset.homeGame)));
}
async function loadHomeGames() {
  try {
    const data = await api("/api/roblox/search?keyword=popular");
    renderHomeGames(data.games || data.data || []);
  } catch { $("#home-game-grid").innerHTML = '<p class="friends-empty">Could not load experiences right now.</p>'; }
}
function formatNumber(n) {
  n = Number(n || 0);
  return n >= 1e6 ? (n/1e6).toFixed(1)+"M" : n >= 1e3 ? (n/1e3).toFixed(1)+"K" : n.toLocaleString();
}
async function searchGames(keyword) {
  navigate("discover");
  $("#search-input").value = keyword;
  $("#results-heading").textContent = "Searching Roblox…";
  $("#game-grid").innerHTML = "";
  try {
    const data = await api("/api/roblox/search?keyword=" + encodeURIComponent(keyword));
    const games = data.games || data.data || [];
    $("#results-heading").textContent = games.length ? `${games.length} results for “${keyword}”` : "No experiences found.";
    $("#game-grid").innerHTML = games.map(game => {
      const id = game.universeId || game.id;
      const image = game.thumbnailUrl || game.imageUrl || "";
      return `<article class="game-card" data-game="${esc(id)}"><img class="game-thumb" src="${esc(image)}" alt="" loading="lazy"><div class="game-info"><h3>${esc(game.name || "Untitled experience")}</h3><p>${formatNumber(game.playerCount || game.playing)} playing</p></div></article>`;
    }).join("");
    document.querySelectorAll("[data-game]").forEach(card => card.addEventListener("click", () => openGame(card.dataset.game)));
  } catch (error) { $("#results-heading").textContent = error.message; }
}
async function openGame(id) {
  currentGame = id; navigate("game");
  $("#game-detail").innerHTML = "<p>Loading experience details…</p>";
  try {
    const [gameData, thumbData] = await Promise.all([
      api("/api/roblox/games/" + encodeURIComponent(id)),
      api("/api/roblox/thumbnails/" + encodeURIComponent(id))
    ]);
    const game = (gameData.data || [])[0] || {};
    const image = (thumbData.data || [])[0]?.imageUrl || "";
    $("#game-detail").innerHTML = `<div class="detail-hero"><img src="${esc(image)}" alt=""><div><div class="eyebrow">ROBLOX EXPERIENCE</div><h1>${esc(game.name || "Experience")}</h1><p>${esc(game.description || "No description provided.")}</p><div class="detail-meta"><span>${formatNumber(game.playing)} playing</span><span>${formatNumber(game.visits)} visits</span><span>👍 ${formatNumber(game.likes)}</span></div><p class="detail-id">Universe ID: ${esc(id)}</p><button class="primary-button" id="play-placeholder">Open experience <span>↗</span></button></div></div>`;
    $("#play-placeholder").addEventListener("click", () => toast("The browser game runtime is a later development milestone."));
  } catch (error) { $("#game-detail").textContent = error.message; }
}

document.querySelectorAll("[data-page]").forEach(a => a.addEventListener("click", e => { e.preventDefault(); navigate(a.dataset.page); }));
document.querySelectorAll("[data-search]").forEach(b => b.addEventListener("click", () => searchGames(b.dataset.search)));
$("#search-form").addEventListener("submit", e => { e.preventDefault(); const q = $("#search-input").value.trim(); if(q) searchGames(q); });
$("#search-shortcut").addEventListener("click", () => { navigate("discover"); $("#search-input").focus(); });
$("#account-button").addEventListener("click", signIn);
$("#hero-login").addEventListener("click", signIn);
$("#profile-login").addEventListener("click", signIn);
$("#friends-signin").addEventListener("click", signIn);
$("#add-friend").addEventListener("click", signIn);
$("#back-discover").addEventListener("click", () => navigate("discover"));
window.addEventListener("hashchange", () => navigate(location.hash.slice(1)));
navigate(location.hash.slice(1) || "home");
checkConfig();
loadHomeGames();
handleOAuthCallback();
