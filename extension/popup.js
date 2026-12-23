"use strict";

const SITE = "https://voego-air.vercel.app";
const DESTINATIONS = [
  { id: "lisboa", name: "Lisboa", country: "Portugal", region: "Europa", url: SITE + "/destinos.html" },
  { id: "gramado", name: "Gramado", country: "Brasil", region: "América do Sul", url: SITE + "/destinos.html" },
  { id: "kyoto", name: "Kyoto", country: "Japão", region: "Ásia", url: SITE + "/destinos.html" },
  { id: "santorini", name: "Santorini", country: "Grécia", region: "Europa", url: SITE + "/destinos.html" },
  { id: "rio", name: "Rio de Janeiro", country: "Brasil", region: "América do Sul", url: SITE + "/destinos.html" },
  { id: "barcelona", name: "Barcelona", country: "Espanha", region: "Europa", url: SITE + "/destinos.html" },
  { id: "paris", name: "Paris", country: "França", region: "Europa", url: SITE + "/destinos.html" },
  { id: " buenos-aires", name: "Buenos Aires", country: "Argentina", region: "América do Sul", url: SITE + "/destinos.html" },
  { id: "new-york", name: "Nova York", country: "Estados Unidos", region: "América do Norte", url: SITE + "/destinos.html" },
  { id: "cape-town", name: "Cidade do Cabo", country: "África do Sul", region: "África", url: SITE + "/destinos.html" },
  { id: "marrakech", name: "Marrakech", country: "Marrocos", region: "África", url: SITE + "/destinos.html" },
  { id: "bali", name: "Bali", country: "Indonésia", region: "Ásia", url: SITE + "/destinos.html" }
];

const $ = (selector) => document.querySelector(selector);
const storage = {
  async get(keys) {
    if (!globalThis.chrome?.storage?.local) return {};
    return chrome.storage.local.get(keys);
  },
  async set(value) {
    if (!globalThis.chrome?.storage?.local) throw new Error("O armazenamento do navegador não está disponível.");
    return chrome.storage.local.set(value);
  },
  async remove(key) {
    if (!globalThis.chrome?.storage?.local) throw new Error("O armazenamento do navegador não está disponível.");
    return chrome.storage.local.remove(key);
  }
};

let favorites = [];

function safeText(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function destinationCard(destination) {
  const isSaved = favorites.includes(destination.id);
  return `
    <article class="destination-card">
      <div class="destination-actions">
        <button class="icon-button ${isSaved ? "saved" : ""}" type="button"
          data-favorite="${safeText(destination.id)}"
          aria-label="${isSaved ? "Remover dos favoritos" : "Salvar nos favoritos"}"
          aria-pressed="${isSaved}">${isSaved ? "♥" : "♡"}</button>
      </div>
      <span class="region">${safeText(destination.region)} · ${safeText(destination.country)}</span>
      <h3>${safeText(destination.name)}</h3>
      <a class="card-open" href="${safeText(destination.url)}" target="_blank" rel="noopener noreferrer">Explorar destino ↗</a>
    </article>`;
}

function renderDestinations(query = "") {
  const normalized = query.trim().toLocaleLowerCase("pt-BR");
  const matches = DESTINATIONS.filter((item) =>
    [item.name, item.country, item.region].some((value) => value.toLocaleLowerCase("pt-BR").includes(normalized))
  );
  $("#destination-list").innerHTML = matches.length
    ? matches.map(destinationCard).join("")
    : '<p class="empty-state">Nenhum destino encontrado. Experimente buscar por país ou região.</p>';
}

function renderFavorites() {
  const saved = DESTINATIONS.filter((item) => favorites.includes(item.id));
  $("#favorite-count").textContent = String(saved.length);
  $("#saved-list").innerHTML = saved.map(destinationCard).join("");
  $("#empty-saved").hidden = saved.length > 0;
  $("#saved-list").hidden = saved.length === 0;
}

async function toggleFavorite(id) {
  if (!DESTINATIONS.some((item) => item.id === id)) return;
  favorites = favorites.includes(id) ? favorites.filter((item) => item !== id) : [...favorites, id];
  try {
    await storage.set({ favorites });
    renderDestinations($("#search").value);
    renderFavorites();
  } catch {
    $("#trip-status").textContent = "Não foi possível salvar. Verifique as permissões do navegador.";
  }
}

function activateTab(tabName) {
  document.querySelectorAll(".tab").forEach((button) => {
    const active = button.dataset.tab === tabName;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  ["explore", "saved", "planner"].forEach((name) => {
    $("#" + name + "-panel").hidden = name !== tabName;
  });
  if (tabName === "saved") renderFavorites();
}

async function loadTrip() {
  const { tripPlan } = await storage.get("tripPlan");
  if (!tripPlan || typeof tripPlan !== "object") return;
  $("#trip-destination").value = typeof tripPlan.destination === "string" ? tripPlan.destination : "";
  $("#trip-start").value = typeof tripPlan.start === "string" ? tripPlan.start : "";
  $("#trip-end").value = typeof tripPlan.end === "string" ? tripPlan.end : "";
  $("#trip-notes").value = typeof tripPlan.notes === "string" ? tripPlan.notes : "";
}

document.addEventListener("click", async (event) => {
  const tab = event.target.closest("[data-tab]");
  if (tab) activateTab(tab.dataset.tab);
  const favorite = event.target.closest("[data-favorite]");
  if (favorite) await toggleFavorite(favorite.dataset.favorite);
});

$("#search").addEventListener("input", (event) => renderDestinations(event.target.value));

$("#trip-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const destination = $("#trip-destination").value.trim();
  const start = $("#trip-start").value;
  const end = $("#trip-end").value;
  if (start && end && end < start) {
    $("#trip-status").textContent = "A data de volta precisa ser igual ou posterior à data de ida.";
    $("#trip-end").focus();
    return;
  }
  try {
    await storage.set({
      tripPlan: {
        destination,
        start,
        end,
        notes: $("#trip-notes").value.trim(),
        updatedAt: new Date().toISOString()
      }
    });
    $("#trip-status").textContent = "Planejamento salvo neste navegador.";
  } catch {
    $("#trip-status").textContent = "Não foi possível salvar o planejamento. Tente novamente.";
  }
});

$("#clear-trip").addEventListener("click", async () => {
  try {
    await storage.remove("tripPlan");
    $("#trip-form").reset();
    $("#trip-status").textContent = "Planejamento removido deste navegador.";
  } catch {
    $("#trip-status").textContent = "Não foi possível limpar o planejamento. Tente novamente.";
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
    event.preventDefault();
    $("#search").focus();
  }
});

(async function init() {
  try {
    const stored = await storage.get(["favorites", "tripPlan"]);
    favorites = Array.isArray(stored.favorites)
      ? [...new Set(stored.favorites.filter((id) => DESTINATIONS.some((item) => item.id === id)))]
      : [];
    renderDestinations();
    renderFavorites();
    await loadTrip();
  } catch {
    renderDestinations();
    renderFavorites();
    $("#trip-status").textContent = "Alguns dados locais não puderam ser carregados.";
  }
})();
