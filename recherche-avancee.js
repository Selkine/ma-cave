/* Recherche avancée de Ma Cave
   Ce fichier complète app.js sans modifier IndexedDB ni les fiches existantes. */
(() => {
  const filterState = {
    color: new Set(),
    grape: new Set(),
    vintage: new Set(),
    region: new Set()
  };

  const fields = [
    { key: "color", label: "Couleur", get: w => w.color },
    { key: "grape", label: "Cépage/Appellation", get: w => w.grape },
    { key: "vintage", label: "Millésime", get: w => w.vintage },
    { key: "region", label: "Région", get: w => w.region }
  ];

  const clean = value => String(value ?? "").trim();
  const norm = value => normalizeSearch(clean(value));

  function activeValuesExcept(exceptKey) {
    return Object.fromEntries(fields
      .filter(field => field.key !== exceptKey)
      .map(field => [field.key, filterState[field.key]]));
  }

  function wineMatchesOtherFilters(wine, excludedKey) {
    const active = activeValuesExcept(excludedKey);
    return fields.every(field => {
      const selected = active[field.key];
      return !selected || selected.size === 0 || selected.has(norm(field.get(wine)));
    });
  }

  function availableValues(field) {
    const values = new Map();
    wines.filter(w => wineMatchesOtherFilters(w, field.key)).forEach(w => {
      const value = clean(field.get(w));
      if (value) values.set(norm(value), value);
    });
    return [...values.entries()]
      .sort((a, b) => a[1].localeCompare(b[1], "fr", { numeric: true, sensitivity: "base" }));
  }

  function selectedFilterCount() {
    return fields.reduce((sum, field) => sum + filterState[field.key].size, 0);
  }

  function buildFilterPanel() {
    let panel = document.getElementById("advancedFilterPanel");
    if (panel) return panel;

    panel = document.createElement("section");
    panel.id = "advancedFilterPanel";
    panel.className = "advanced-filter-panel";
    panel.hidden = true;
    panel.setAttribute("aria-label", "Filtres avancés");
    panel.innerHTML = `
      <div class="advanced-filter-heading">
        <strong>Filtrer les bouteilles</strong>
        <button type="button" id="closeAdvancedFilters" class="filter-close" aria-label="Fermer">×</button>
      </div>
      <div id="advancedFilterGroups" class="advanced-filter-groups"></div>
      <div class="advanced-filter-actions">
        <button type="button" id="clearAdvancedFilters" class="filter-clear">Tout effacer</button>
        <span id="advancedFilterCount" class="muted" aria-live="polite"></span>
      </div>`;
    const searchRow = document.getElementById("searchInput")?.parentElement;
    if (searchRow) searchRow.insertAdjacentElement("afterend", panel);

    panel.querySelector("#closeAdvancedFilters").addEventListener("click", () => {
      panel.hidden = true;
    });
    panel.querySelector("#clearAdvancedFilters").addEventListener("click", () => {
      fields.forEach(field => filterState[field.key].clear());
      refreshAdvancedFilters();
      renderWines();
    });
    return panel;
  }

  function renderFilterGroups() {
    const panel = buildFilterPanel();
    const groups = panel.querySelector("#advancedFilterGroups");

    groups.innerHTML = fields.map(field => {
      const values = availableValues(field);
      const selected = filterState[field.key];
      const choices = values.map(([key, label]) => `
        <label class="filter-option">
          <input type="checkbox" data-filter="${field.key}" value="${escapeHTML(key)}"
            ${selected.has(key) ? "checked" : ""}>
          <span>${escapeHTML(label)}</span>
        </label>`).join("");

      return `
        <fieldset class="filter-group">
          <legend>${field.label}</legend>
          <div class="filter-options">
            ${choices || '<span class="filter-empty">Aucune valeur disponible</span>'}
          </div>
        </fieldset>`;
    }).join("");

    groups.querySelectorAll('input[type="checkbox"][data-filter]').forEach(input => {
      input.addEventListener("change", () => {
        const key = input.dataset.filter;
        if (input.checked) filterState[key].add(input.value);
        else filterState[key].delete(input.value);
        refreshAdvancedFilters();
        renderWines();
      });
    });

    panel.querySelector("#advancedFilterCount").textContent =
      selectedFilterCount() ? `${selectedFilterCount()} critère(s) sélectionné(s)` : "Aucun filtre sélectionné";
  }

  function refreshAdvancedFilters() {
    renderFilterGroups();
    const button = document.getElementById("advancedFilterButton");
    if (button) {
      const count = selectedFilterCount();
      button.textContent = count ? `Filtres (${count})` : "Filtres";
      button.setAttribute("aria-expanded", String(!document.getElementById("advancedFilterPanel").hidden));
    }
  }

  function addFilterControls() {
    const search = document.getElementById("searchInput");
    if (!search || document.getElementById("advancedFilterButton")) return;

    const row = document.createElement("div");
    row.className = "search-filter-row";
    search.parentNode.insertBefore(row, search);
    row.appendChild(search);

    const button = document.createElement("button");
    button.type = "button";
    button.id = "advancedFilterButton";
    button.className = "advanced-filter-button";
    button.textContent = "Filtres";
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-controls", "advancedFilterPanel");
    button.addEventListener("click", () => {
      const panel = buildFilterPanel();
      panel.hidden = !panel.hidden;
      refreshAdvancedFilters();
      button.setAttribute("aria-expanded", String(!panel.hidden));
    });
    row.appendChild(button);

    buildFilterPanel();
    refreshAdvancedFilters();
  }

  // Remplace uniquement le rendu de l'inventaire ; les autres traitements
  // (statistiques, historique et vins récents) restent ceux de app.js.
  window.renderWines = function renderWinesWithAdvancedFilters() {
    if (!db) return;

    addFilterControls();

    const searchInput = document.getElementById("searchInput");
    const searchWords = norm(searchInput?.value || "").split(" ").filter(Boolean);

    const filtered = wines.filter(w => {
      const searchableText = norm([
        w.name, w.domain, w.region, w.grape, w.vintage,
        w.color, w.location, w.comments
      ].join(" "));

      const matchesText = searchWords.every(word => searchableText.includes(word));
      const matchesFilters = fields.every(field => {
        const selected = filterState[field.key];
        return selected.size === 0 || selected.has(norm(field.get(w)));
      });
      return matchesText && matchesFilters;
    });

    document.getElementById("wineList").innerHTML =
      filtered.map(wineCard).join("") ||
      "<p class='muted'>Aucun vin ne correspond à ces critères.</p>";

    document.getElementById("recentWines").innerHTML =
      wines.slice(-3).reverse().map(wineCard).join("") ||
      "<p class='muted'>Aucun vin enregistré.</p>";

    document.getElementById("totalBottles").textContent =
      wines.reduce((sum, w) => sum + (Number(w.quantity) || 0), 0);
    document.getElementById("totalWines").textContent = wines.length;

    const cellarValue = wines.reduce((sum, wine) => {
      const unitPrice = Number(wine.price);
      const quantity = Number(wine.quantity) || 0;
      return sum + (Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice * quantity : 0);
    }, 0);
    const cellarValueElement = document.getElementById("cellarValue");
    if (cellarValueElement) cellarValueElement.textContent = formatEuro(cellarValue);

    refreshAdvancedFilters();
    renderHistory();
  };

  // Réinitialise les filtres en quittant l'inventaire, comme la recherche textuelle.
  const originalShowPage = window.showPage;
  window.showPage = function showPageWithFilterReset(page, button) {
    if (page !== "inventory") {
      fields.forEach(field => filterState[field.key].clear());
      const panel = document.getElementById("advancedFilterPanel");
      if (panel) panel.hidden = true;
    }
    originalShowPage(page, button);
    if (page === "inventory") refreshAdvancedFilters();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addFilterControls, { once: true });
  } else {
    addFilterControls();
  }
})();
