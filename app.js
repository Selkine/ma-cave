const DB_NAME = "MaCaveDB";
const DB_VERSION = 1;

let db;
let wines = [];
let history = [];
let editingId = null;

// 1. OUVERTURE DE LA BASE DE DONNÉES

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = event => {
      const database = event.target.result;

      if (!database.objectStoreNames.contains("wines")) {
        database.createObjectStore("wines", { keyPath: "id" });
      }

      if (!database.objectStoreNames.contains("history")) {
        database.createObjectStore("history", { keyPath: "id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

// 2. FONCTIONS DE STOCKAGE

function getAll(storeName) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName, "readonly")
      .objectStore(storeName).getAll();

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function saveRecord(storeName, record) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    transaction.objectStore(storeName).put(record);

    transaction.oncomplete = resolve;
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

// 3. INITIALISATION

async function initialize() {
  try {
    db = await openDatabase();

    wines = await getAll("wines");
    history = await getAll("history");

    // Nouvelle structure : un emplacement indépendant par bouteille.
    // La première migration remet volontairement tous les anciens emplacements à vide.
    for (const wine of wines) {
      if (wine.locationVersion !== 2) {
        wine.locations = Array(Math.max(0, Number(wine.quantity) || 0)).fill(null);
        wine.location = "";
        wine.locationVersion = 2;
        await saveRecord("wines", wine);
      }
    }
    wines = await getAll("wines");

    // Ajouter les vins de démonstration uniquement au premier lancement.
    // Les données déjà présentes dans IndexedDB ne sont pas modifiées.

    if (wines.length === 0 &&
        history.length === 0 &&
        localStorage.getItem("demoLoaded") !== "true") {

      const examples = [
        {
          id: 1,
          name: "Château Margaux",
          domain: "Château Margaux",
          region: "Bordeaux",
          vintage: 2018,
          color: "Rouge",
          quantity: 2,
          location: "Étagère 1",
          endDate: "2035-12-31",
          photo: "",
          comments: ""
        },
        {
          id: 2,
          name: "Chablis Premier Cru",
          domain: "Domaine William Fèvre",
          region: "Bourgogne",
          vintage: 2022,
          color: "Blanc",
          quantity: 3,
          location: "Étagère 2",
          endDate: "2028-12-31",
          photo: "",
          comments: ""
        },
        {
          id: 3,
          name: "Côtes du Rhône",
          domain: "Guigal",
          region: "Vallée du Rhône",
          vintage: 2021,
          color: "Rouge",
          quantity: 4,
          location: "Étagère 3",
          endDate: "2029-12-31",
          photo: "",
          comments: ""
        }
      ];

      for (const wine of examples) {
        wine.locations = Array(Math.max(0, Number(wine.quantity) || 0)).fill(null);
        wine.location = "";
        wine.locationVersion = 2;
        await saveRecord("wines", wine);
      }

      localStorage.setItem("demoLoaded", "true");
      wines = await getAll("wines");
    }

    renderWines();

  } catch (error) {
    console.error("Erreur de stockage :", error);
    alert("Impossible d'ouvrir la base de données.");
  }
}

// 4. NAVIGATION

function showPage(page, button) {
  const pageElement = document.getElementById(page);
  if (!pageElement) return;

  // Si on quitte l'inventaire, effacer la recherche.
  if (page !== "inventory") {
    const searchInput = document.getElementById("searchInput");

    if (searchInput) {
      searchInput.value = "";
    }
  }

  // Changer de page.
  document.querySelectorAll(".page").forEach(p => {
    p.classList.remove("active");
  });

  pageElement.classList.add("active");

  // Mettre à jour le bouton de navigation.
  document.querySelectorAll(".nav-item").forEach(b => {
    b.classList.remove("active");
  });

  if (button) {
    button.classList.add("active");
  } else {
    const index = ["dashboard", "inventory", "history", "settings"].indexOf(page);
    const nav = document.querySelectorAll(".nav-item");

    if (nav[index]) {
      nav[index].classList.add("active");
    }
  }

  // Actualiser l'affichage des vins.
  renderWines();
}

// 5. OUVERTURE ET FERMETURE DU FORMULAIRE

function openModal() {
  editingId = null;

  const form = document.getElementById("wineForm");
  form.reset();
  form.querySelector('input[name="quantity"]').value = 1;
  renderLocationFields([null]);

  document.querySelector("#wineModal h2").textContent =
    "Ajouter un vin";

  document.getElementById("wineModal").showModal();
}

function closeModal() {
  document.getElementById("wineModal").close();
}

// 6. AFFICHAGE DES VINS

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function winePhoto(photo, color) {
  if (photo) {
    return `<img class="wine-photo" src="${photo}" alt="Photo de la bouteille">`;
  }

  // Verre de vin par défaut : la couleur du liquide dépend du type de vin.
  const wineColors = {
    rouge: "#762f3d",
    blanc: "#e8cf83",
    rose: "#e99aa5",
    champagne: "#f0d98a"
  };
  const normalizedColor = normalizeSearch(color);
  const liquidColor = wineColors[normalizedColor] || "#b9a58a";
  const isChampagne = normalizedColor === "champagne";
  const label = isChampagne ? "Coupe de champagne" : (color ? `Verre de vin ${escapeHTML(color.toLowerCase())}` : "Verre de vin");

  return `
    <div class="wine-placeholder" role="img" aria-label="${label}">
      <svg viewBox="0 0 64 84" width="48" height="68" aria-hidden="true">
        ${isChampagne ? `
          <path d="M9 10h46c-1 17-9 27-23 27S10 27 9 10Z"
            fill="rgba(255,255,255,0.72)" stroke="#b9b2aa" stroke-width="2"/>
          <path d="M12 17h40c-2 11-9 17-20 17s-18-6-20-17Z"
            fill="${liquidColor}" opacity="0.92"/>
          <path d="M32 37v35M21 75h22" fill="none" stroke="#b9b2aa"
            stroke-width="2.5" stroke-linecap="round"/>
          <path d="M14 13h36" stroke="white" stroke-width="2" opacity="0.8"/>
        ` : `
          <path d="M13 7h38l-3 27c-1 12-8 19-16 19s-15-7-16-19L13 7Z"
            fill="rgba(255,255,255,0.72)" stroke="#b9b2aa" stroke-width="2"/>
          <path d="M16 25h32l-1 9c-1 11-7 16-15 16s-14-5-15-16l-1-9Z"
            fill="${liquidColor}" opacity="0.92"/>
          <path d="M32 53v19M21 75h22" fill="none" stroke="#b9b2aa"
            stroke-width="2.5" stroke-linecap="round"/>
          <path d="M18 11h28" stroke="white" stroke-width="2" opacity="0.8"/>
        `}
      </svg>
    </div>
  `;
}

function wineCard(w) {
  const photo = winePhoto(w.photo, w.color);
  const vintage = w.vintage || "Sans millésime";

  return `
    <article class="wine-card wine-card-clickable"
      role="button" tabindex="0"
      onclick="openWineDetails(${w.id})"
      onkeydown="if(event.key === 'Enter' || event.key === ' '){event.preventDefault();openWineDetails(${w.id});}"
      aria-label="Ouvrir la fiche de ${escapeHTML(w.name)}">

      ${photo}

      <div class="wine-info wine-summary">
        <h3>${escapeHTML(w.name)}</h3>
        <p>${escapeHTML(w.color || "Couleur non précisée")}</p>
        <p>${escapeHTML(w.region || "Région non précisée")}</p>
        <p>${escapeHTML(w.grape || "Cépage/Appellation non renseigné")}</p>
        <p>${escapeHTML(vintage)}</p>
      </div>

      <div class="wine-location">
        ${renderLocationSummary(w)}
      </div>

    </article>
  `;
}

function openWineDetails(id) {
  const wine = wines.find(w => w.id === id);
  if (!wine) return;

  let modal = document.getElementById("wineDetailsModal");
  if (!modal) {
    modal = document.createElement("dialog");
    modal.id = "wineDetailsModal";
    modal.className = "wine-details-modal";
    document.body.appendChild(modal);
  }

  const photo = winePhoto(wine.photo, wine.color);
  const details = [
    ["Nom/Domaine", wine.name],
    ["Couleur", wine.color],
    ["Région", wine.region],
    ["Cépage/Appellation", wine.grape || "Non renseigné"],
    ["Année", wine.vintage || "Sans millésime"],
    ["Prix unitaire", formatEuro(wine.price)],
    ["Quantité", `${wine.quantity} bouteille(s)`],
    ["Emplacements", (wine.locations || []).map((location, index) =>
      `Emplacement ${index + 1} : ${formatLocationDetailed(location) || "Non défini"}`
    ).join("\n") || "Aucun emplacement renseigné"],
    ["Garde jusqu'au", wine.endDate || "Non renseignée"]
  ];

  modal.innerHTML = `
    <div class="wine-details-toolbar">
      <button class="wine-icon-button delete-icon" type="button"
        onclick="closeWineDetails(); deleteWine(${wine.id});"
        aria-label="Supprimer la fiche" title="Supprimer la fiche">🗑️</button>
      <button class="wine-icon-button edit-icon" type="button"
        onclick="closeWineDetails(); editWine(${wine.id});"
        aria-label="Modifier la fiche" title="Modifier la fiche">✏️</button>
    </div>
    <div class="modal-heading">
      <h2>Fiche du vin</h2>
      <button class="close-button" type="button" onclick="closeWineDetails()" aria-label="Fermer">×</button>
    </div>
    <div class="wine-details-header">${photo}<h3>${escapeHTML(wine.name)}</h3></div>
    <div class="wine-details-fields">
      ${details.map(([label, value]) => `
        <p><strong>${escapeHTML(label)} :</strong> ${escapeHTML(value).replace(/\n/g, "<br>")}</p>
      `).join("")}
    </div>
    <div class="wine-details-notes">
      <strong>Notes</strong>
      <p>${wine.comments ? escapeHTML(wine.comments).replace(/\n/g, "<br>") : "Aucune note."}</p>
    </div>
    <div class="wine-details-actions">
      <button type="button" onclick="closeWineDetails(); consumeWine(${wine.id});" ${wine.quantity <= 0 ? "disabled" : ""}>Consommer une bouteille</button>
    </div>
  `;

  modal.showModal();
}

function closeWineDetails() {
  const modal = document.getElementById("wineDetailsModal");
  if (modal?.open) modal.close();
}

function normalizeSearch(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function formatEuro(value) {
  if (value === null || value === undefined || value === "") return "Non renseigné";
  const price = Number(value);
  if (!Number.isFinite(price) || price < 0) return "Non renseigné";
  return price.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
}

function renderWines() {
  if (!db) return;

  const searchInput = document.getElementById("searchInput");
  const search = normalizeSearch(searchInput?.value || "");

  const searchWords = search.split(" ").filter(Boolean);

  const filtered = wines.filter(w => {
    const searchableText = normalizeSearch([
      w.name,
      w.region,
      w.grape,
      w.vintage,
      w.color,
      getWineLocationsText(w),
      w.comments
    ].join(" "));

    return searchWords.every(word =>
      searchableText.includes(word)
    );
  });

  document.getElementById("wineList").innerHTML =
    filtered.map(wineCard).join("") ||
    "<p class='muted'>Aucun vin trouvé.</p>";

  document.getElementById("recentWines").innerHTML =
    wines.slice(-3).reverse().map(wineCard).join("") ||
    "<p class='muted'>Aucun vin enregistré.</p>";

  document.getElementById("totalBottles").textContent =
    wines.reduce((sum, w) => sum + w.quantity, 0);

  document.getElementById("totalWines").textContent =
    wines.length;

  const cellarValue = wines.reduce((sum, wine) => {
    const unitPrice = Number(wine.price);
    const quantity = Number(wine.quantity) || 0;
    return sum + (Number.isFinite(unitPrice) && unitPrice > 0 ? unitPrice * quantity : 0);
  }, 0);
  const cellarValueElement = document.getElementById("cellarValue");
  if (cellarValueElement) cellarValueElement.textContent = formatEuro(cellarValue);

  renderHistory();
}

// 7. AJOUT ET MODIFICATION D'UN VIN

document.getElementById("wineForm").addEventListener(
  "submit", async function(event) {
    event.preventDefault();

    const form = event.target;
    const data = new FormData(form);

    const oldWine = wines.find(w => w.id === editingId);
    const file = data.get("photo");

    let photo = oldWine?.photo || "";

    if (file && file.size > 0) {
      if (!file.type.startsWith("image/")) {
        alert("Veuillez sélectionner une image.");
        return;
      }

      // Limiter les photos à 5 Mo.
      if (file.size > 5 * 1024 * 1024) {
        alert("La photo doit faire moins de 5 Mo.");
        return;
      }

      try {
        photo = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(file);
        });
      } catch (error) {
        console.error(error);
        alert("Impossible de lire la photo sélectionnée.");
        return;
      }
    }

    const wine = {
      id: editingId || Date.now(),
      name: data.get("name").trim(),
      region: data.get("region"),
      grape: data.get("grape"),
      vintage: data.get("vintage"),
      color: data.get("color"),
      quantity: Number(data.get("quantity")),
      price: data.get("price") === "" ? null : Number(data.get("price")),
      locations: getLocationRowsFromForm(),
      location: "",
      locationVersion: 2,
      endDate: data.get("endDate"),
      comments: (data.get("comments") || "").trim(),
      photo
    };

    while (wine.locations.length < wine.quantity) wine.locations.push(null);
    wine.locations = wine.locations.slice(0, wine.quantity);

    if (!wine.name || !Number.isInteger(wine.quantity) ||
        wine.quantity < 1 || (wine.price !== null && (!Number.isFinite(wine.price) || wine.price < 0))) {
      alert("Vérifiez le nom, la quantité et le prix (qui doit être positif ou nul).");
      return;
    }

    if (!validateWineLocations(wine.locations)) {
      alert("Un même emplacement ne peut pas être attribué à deux bouteilles. Vérifiez les emplacements sélectionnés.");
      return;
    }

    try {
      await saveRecord("wines", wine);

      wines = await getAll("wines");

      closeModal();
      form.reset();
      editingId = null;

      showPage("inventory");

    } catch (error) {
      console.error(error);
      alert("Erreur lors de l'enregistrement du vin.");
    }
  }
);

// 8. MODIFIER UN VIN

function editWine(id) {
  const wine = wines.find(w => w.id === id);
  if (!wine) return;

  editingId = id;

  const form = document.getElementById("wineForm");

  for (const field of [
    "name", "region", "grape", "vintage",
    "color", "quantity", "price", "endDate", "comments"
  ]) {
    form.elements[field].value = wine[field] ?? "";
  }

  renderLocationFields(Array.isArray(wine.locations) ? wine.locations :
    Array(Math.max(1, Number(wine.quantity) || 1)).fill(null));

  // Le navigateur ne permet pas de préremplir un champ de type fichier.
  // Si aucune nouvelle photo n'est choisie, l'ancienne est conservée.
  form.elements.photo.value = "";

  document.querySelector("#wineModal h2").textContent =
    "Modifier le vin";

  document.getElementById("wineModal").showModal();
}

// 9. SUPPRIMER UNE FICHE DE VIN

async function deleteWine(id) {
  const wine = wines.find(w => w.id === id);
  if (!wine) return;

  const confirmed = confirm(
    `Supprimer définitivement la fiche « ${wine.name} » et ses ${wine.quantity} bouteille(s) de l'inventaire ?\n\nCette action ne sera pas ajoutée à l'historique. Les consommations déjà enregistrées resteront dans l'historique.`
  );

  if (!confirmed) return;

  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction("wines", "readwrite");
      transaction.objectStore("wines").delete(id);

      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });

    wines = await getAll("wines");
    renderWines();

  } catch (error) {
    console.error(error);
    alert("Erreur lors de la suppression de la fiche.");
  }
}

// 10. CONSOMMER UNE BOUTEILLE

function consumeWine(id) {
  const wine = wines.find(w => w.id === id);

  if (!wine || wine.quantity <= 0) return;

  const locations = Array.isArray(wine.locations)
    ? [...wine.locations]
    : Array(Math.max(0, Number(wine.quantity) || 0)).fill(null);

  // Adapter la liste au nombre réel de bouteilles.
  while (locations.length < wine.quantity) locations.push(null);
  locations.length = wine.quantity;

  // Si plusieurs bouteilles, demander laquelle est consommée.
  if (wine.quantity > 1) {
    let modal = document.getElementById("consumeLocationModal");

    if (!modal) {
      modal = document.createElement("dialog");
      modal.id = "consumeLocationModal";
      modal.className = "wine-details-modal";
      document.body.appendChild(modal);
    }

    modal.innerHTML = `
      <div class="modal-heading">
        <h2>Choisir la bouteille</h2>
        <button class="close-button" type="button"
          onclick="document.getElementById('consumeLocationModal').close()"
          aria-label="Fermer">×</button>
      </div>

      <p>Quelle bouteille de <strong>${escapeHTML(wine.name)}</strong>
      souhaitez-vous consommer ?</p>

      <div class="consume-location-options">
        ${locations.map((location, index) => `
          <label class="consume-location-option">
            <input type="radio" name="consumeLocation"
              value="${index}" ${index === 0 ? "checked" : ""}>
            <span>
              <strong>Bouteille ${index + 1}</strong>
              <span>
                ${escapeHTML(
                  formatLocationDetailed(location) || "Emplacement non défini"
                )}
              </span>
            </span>
          </label>
        `).join("")}
      </div>

      <div class="wine-details-actions">
        <button type="button" onclick="
          const selected = document.querySelector(
            'input[name=consumeLocation]:checked'
          );
          if (selected) {
            const index = Number(selected.value);
            document.getElementById('consumeLocationModal').close();
            completeWineConsumption(${wine.id}, index);
          }
        ">Confirmer la consommation</button>
      </div>
    `;

    modal.showModal();
    return;
  }

  // Une seule bouteille : pas besoin de choisir un emplacement.
  if (!confirm("Confirmer la consommation d'une bouteille de " +
      wine.name + " ?")) return;

  completeWineConsumption(id, 0);
}


async function completeWineConsumption(id, locationIndex) {
  const wine = wines.find(w => w.id === id);

  if (!wine || wine.quantity <= 0) return;

  const currentLocations = Array.isArray(wine.locations)
    ? [...wine.locations]
    : Array(Math.max(0, Number(wine.quantity) || 0)).fill(null);

  while (currentLocations.length < wine.quantity) {
    currentLocations.push(null);
  }

  const consumedLocation = currentLocations[locationIndex] || null;

  // Retirer précisément l'emplacement de la bouteille choisie.
  currentLocations.splice(locationIndex, 1);

  const remainingQuantity = wine.quantity - 1;

  const record = {
    id: Date.now(),
    wineId: wine.id,
    name: wine.name,
    region: wine.region,
    grape: wine.grape,
    vintage: wine.vintage,
    color: wine.color,
    location: formatLocation(consumedLocation),
    endDate: wine.endDate,
    photo: wine.photo || "",
    date: new Date().toISOString(),
    quantity: 1
  };

  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(
        ["wines", "history"], "readwrite"
      );

      const wineStore = transaction.objectStore("wines");
      const historyStore = transaction.objectStore("history");

      if (remainingQuantity === 0) {
        wineStore.delete(wine.id);
      } else {
        wineStore.put({
          ...wine,
          quantity: remainingQuantity,
          locations: currentLocations,
          location: "",
          locationVersion: 2
        });
      }

      historyStore.add(record);

      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });

    wines = await getAll("wines");
    history = await getAll("history");

    renderWines();

  } catch (error) {
    console.error(error);
    alert("Erreur lors de la consommation. Aucune modification n'a été confirmée.");
  }
}

// 11. HISTORIQUE

function renderHistory() {
  const container = document.getElementById("historyList");
  if (!container) return;

  const sorted = [...history].sort(
    (a, b) => new Date(b.date) - new Date(a.date)
  );

  container.innerHTML = sorted.map(item => {
    const photo = winePhoto(item.photo, item.color);
    const details = [
      item.region,
      item.grape,
      item.color,
      item.location ? `Emplacement : ${item.location}` : ""
    ].filter(Boolean).map(escapeHTML).join(" · ");

    const date = new Date(item.date);
    const formattedDate = Number.isNaN(date.getTime())
      ? "Date inconnue"
      : date.toLocaleDateString("fr-FR");

    return `
      <article class="wine-card" style="position:relative; padding-top:42px;">
        <button class="wine-icon-button delete-icon" type="button"
          style="position:absolute; top:6px; left:6px;"
          onclick="deleteHistoryEntry(${item.id})"
          aria-label="Supprimer cette consommation" title="Supprimer cette consommation">🗑️</button>
        ${photo}
        <div class="wine-info">
          <h3>${escapeHTML(item.name)}</h3>
          <p>${escapeHTML(item.vintage || "Sans millésime")}</p>
          ${details ? `<p>${details}</p>` : ""}
          <p>Consommé le ${formattedDate}</p>
        </div>
      </article>
    `;
  }).join("") || "<p class='muted'>Aucune consommation enregistrée.</p>";
}

async function deleteHistoryEntry(id) {
  const item = history.find(entry => entry.id === id);
  if (!item) return;

  if (!confirm(`Supprimer définitivement cette consommation de « ${item.name} » de l'historique ?\n\nLe stock de l'inventaire ne sera pas modifié.`)) return;

  try {
    await new Promise((resolve, reject) => {
      const transaction = db.transaction("history", "readwrite");
      transaction.objectStore("history").delete(id);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
    history = await getAll("history");
    renderHistory();
  } catch (error) {
    console.error(error);
    alert("Erreur lors de la suppression de cette consommation.");
  }
}

// EMPLACEMENTS INDIVIDUELS : une ligne par bouteille.
const LOCATION_SHELVES = Array.from({ length: 10 }, (_, i) => String(i + 1));
const LOCATION_ROWS = "ABCDEFGHIJKLMNO".split("");
const LOCATION_SLOTS = Array.from({ length: 12 }, (_, i) => String(i + 1));

function normalizeLocation(location) {
  if (!location) return null;
  const shelf = String(location.shelf ?? "");
  const row = String(location.row ?? "").toUpperCase();
  const slot = String(location.slot ?? "");
  return shelf && row && slot ? { shelf, row, slot } : null;
}

function locationKey(location) {
  const loc = normalizeLocation(location);
  return loc ? `${loc.shelf}|${loc.row}|${loc.slot}` : "";
}

function formatLocation(location) {
  const loc = normalizeLocation(location);
  return loc ? `E${loc.shelf} R${loc.row} C${loc.slot}` : "";
}

function formatLocationDetailed(location) {
  const loc = normalizeLocation(location);
  return loc
    ? `Étagère ${loc.shelf}, Rang ${loc.row}, Casier ${loc.slot}`
    : "";
}

function getWineLocationsText(wine) {
  return (Array.isArray(wine.locations) ? wine.locations : [])
    .map(formatLocation).filter(Boolean).join(" ");
}

function renderLocationSummary(wine) {
  const quantity = Math.max(0, Number(wine.quantity) || 0);
  const locations = Array.isArray(wine.locations) ? wine.locations : [];
  return Array.from({ length: quantity }, (_, index) => {
    const formatted = formatLocation(locations[index]);
    return `<div class="wine-location-line">${escapeHTML(formatted || "E– R– C–")}</div>`;
  }).join("");
}

function getOccupiedLocationKeys(exceptWineId = editingId) {
  const occupied = new Set();
  for (const wine of wines) {
    if (wine.id === exceptWineId) continue;
    for (const location of (Array.isArray(wine.locations) ? wine.locations : [])) {
      const key = locationKey(location);
      if (key) occupied.add(key);
    }
  }
  return occupied;
}

function getLocationRowsFromForm() {
  const container = document.getElementById("locationFields");
  if (!container) return [];
  return [...container.querySelectorAll(".location-entry")].map(entry => {
    const shelf = entry.querySelector('[data-part="shelf"]').value;
    const row = entry.querySelector('[data-part="row"]').value;
    const slot = entry.querySelector('[data-part="slot"]').value;
    return shelf && row && slot ? { shelf, row, slot } : null;
  });
}

function validateWineLocations(locations) {
  const occupied = getOccupiedLocationKeys();
  const seen = new Set();
  for (const location of locations) {
    const key = locationKey(location);
    if (!key) continue;
    if (occupied.has(key) || seen.has(key)) return false;
    seen.add(key);
  }
  return true;
}

function makeLocationSelect(part, label, options, selected, disabled = false) {
  const select = document.createElement("select");
  select.dataset.part = part;
  select.setAttribute("aria-label", label);
  select.disabled = disabled;
  const placeholder = { shelf: "Étagère", row: "Rang", slot: "Casier" }[part] || label;
  select.innerHTML = `<option value="">${disabled ? "Choisir d'abord" : placeholder}</option>` +
    options.map(value => `<option value="${escapeHTML(value)}">${escapeHTML(value)}</option>`).join("");
  if (selected && options.includes(String(selected))) select.value = String(selected);
  return select;
}

function renderLocationFields(savedLocations = null) {
  const container = document.getElementById("locationFields");
  const quantityInput = document.querySelector('#wineForm [name="quantity"]');
  if (!container || !quantityInput) return;

  const quantity = Math.max(1, Math.min(500, Number(quantityInput.value) || 1));
  const previous = Array.isArray(savedLocations) ? savedLocations : getLocationRowsFromForm();
  const locations = Array.from({ length: quantity }, (_, index) => normalizeLocation(previous[index]));
  container.innerHTML = "";

  locations.forEach((location, index) => {
    const entry = document.createElement("div");
    entry.className = "location-entry";
    entry.dataset.index = String(index);

    const heading = document.createElement("strong");
    heading.className = "location-entry-title";
    heading.textContent = `Emplacement ${index + 1}`;
    entry.appendChild(heading);

    const controls = document.createElement("div");
    controls.className = "location-selects";
    const shelf = makeLocationSelect("shelf", `Étagère emplacement ${index + 1}`, LOCATION_SHELVES, location?.shelf || "");
    const row = makeLocationSelect("row", `Rang emplacement ${index + 1}`, LOCATION_ROWS, location?.row || "", !location?.shelf);
    const slot = makeLocationSelect("slot", `Casier emplacement ${index + 1}`, LOCATION_SLOTS, location?.slot || "", !(location?.shelf && location?.row));
    [
      ["Étagère", shelf],
      ["Rang", row],
      ["Casier", slot]
    ].forEach(([label, select]) => {
      const field = document.createElement("div");
      field.className = "location-select-field";

      const title = document.createElement("label");
      title.className = "location-select-label";
      title.textContent = label;

      field.append(title, select);
      controls.appendChild(field);
    });
    entry.appendChild(controls);
    container.appendChild(entry);

    shelf.addEventListener("change", () => {
      row.value = "";
      slot.value = "";
      refreshLocationAvailability();
    });
    row.addEventListener("change", () => {
      slot.value = "";
      refreshLocationAvailability();
    });
    slot.addEventListener("change", refreshLocationAvailability);
  });

  refreshLocationAvailability();
}

function refreshLocationAvailability() {
  const container = document.getElementById("locationFields");
  if (!container) return;
  const entries = [...container.querySelectorAll(".location-entry")];
  const baseOccupied = getOccupiedLocationKeys();

  entries.forEach((entry, index) => {
    const shelfSelect = entry.querySelector('[data-part="shelf"]');
    const rowSelect = entry.querySelector('[data-part="row"]');
    const slotSelect = entry.querySelector('[data-part="slot"]');
    const current = {
      shelf: shelfSelect.value,
      row: rowSelect.value,
      slot: slotSelect.value
    };

    // Les sélections des autres lignes du même formulaire sont également réservées.
    const occupied = new Set(baseOccupied);
    entries.forEach((other, otherIndex) => {
      if (otherIndex === index) return;
      const s = other.querySelector('[data-part="shelf"]').value;
      const r = other.querySelector('[data-part="row"]').value;
      const c = other.querySelector('[data-part="slot"]').value;
      if (s && r && c) occupied.add(`${s}|${r}|${c}`);
    });

    const isFree = (s, r, c) => !occupied.has(`${s}|${r}|${c}`) ||
      (current.shelf === s && current.row === r && current.slot === c);

    const availableShelves = LOCATION_SHELVES.filter(s =>
      LOCATION_ROWS.some(r => LOCATION_SLOTS.some(c => isFree(s, r, c)))
    );
    const availableRows = current.shelf ? LOCATION_ROWS.filter(r =>
      LOCATION_SLOTS.some(c => isFree(current.shelf, r, c))
    ) : [];
    const availableSlots = current.shelf && current.row
      ? LOCATION_SLOTS.filter(c => isFree(current.shelf, current.row, c)) : [];

    const updateSelect = (select, part, label, options, selected, disabled) => {
      const value = selected && (options.includes(selected) ||
        (part === "shelf" && selected)) ? selected : "";
      const replacement = makeLocationSelect(part, label, options, value, disabled);
      select.replaceWith(replacement);
      return replacement;
    };

    const newShelf = updateSelect(shelfSelect, "shelf", `Étagère emplacement ${index + 1}`,
      availableShelves, current.shelf, false);
    const newRow = updateSelect(rowSelect, "row", `Rang emplacement ${index + 1}`,
      availableRows, current.row, !current.shelf);
    const newSlot = updateSelect(slotSelect, "slot", `Casier emplacement ${index + 1}`,
      availableSlots, current.slot, !(current.shelf && current.row));

    // Les événements doivent être réattachés après remplacement des listes.
    newShelf.addEventListener("change", () => {
      newRow.value = "";
      newSlot.value = "";
      refreshLocationAvailability();
    });
    newRow.addEventListener("change", () => {
      newSlot.value = "";
      refreshLocationAvailability();
    });
    newSlot.addEventListener("change", refreshLocationAvailability);
  });
}

function initLocationMenus() {
  const quantityInput = document.querySelector('#wineForm [name="quantity"]');
  if (quantityInput) {
    quantityInput.addEventListener("change", () => renderLocationFields());
  }
  renderLocationFields([null]);
}

initLocationMenus();

// 12. DÉMARRAGE

initialize();

async function checkForUpdates() {
  const status = document.getElementById("updateStatus");

  if (!("serviceWorker" in navigator)) {
    status.textContent = "Les mises à jour ne sont pas prises en charge.";
    return;
  }

  status.textContent = "Recherche des mises à jour...";

  try {
    const registration = await navigator.serviceWorker.getRegistration();

    if (!registration || !registration.active) {
      status.textContent = "Service de mise à jour indisponible.";
      return;
    }
    const worker = registration.active;

    const handleMessage = event => {
      if (event.data?.type === "UPDATE_RESULT") {
        navigator.serviceWorker.removeEventListener("message", handleMessage);

        if (event.data.updated) {
          status.textContent = "Mise à jour téléchargée ! Recharger l'application ?";
          if (confirm("Une mise à jour est disponible. Voulez-vous recharger Ma Cave ?")) {
            window.location.reload();
          }
        } else {
          status.textContent = "Votre application est déjà à jour.";
        }
      }

      if (event.data?.type === "UPDATE_ERROR") {
        navigator.serviceWorker.removeEventListener("message", handleMessage);
        status.textContent = "Erreur pendant la recherche. Vérifiez votre connexion Internet.";
      }
    };

    navigator.serviceWorker.addEventListener("message", handleMessage);

    worker.postMessage({
      type: "CHECK_FOR_UPDATES"
    });

    status.textContent = "Vérification en cours...";
  } catch (error) {
    status.textContent = "Impossible de vérifier les mises à jour.";
    console.error(error);
  }
}
// 13. SAUVEGARDE ET RESTAURATION DE LA BASE

async function exportDatabaseBackup() {
  try {
    // Relire directement IndexedDB pour exporter toutes les données à jour.
    const currentWines = await getAll("wines");
    const currentHistory = await getAll("history");

    const backup = {
      format: "ma-cave-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      wines: currentWines,
      history: currentHistory
    };

    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: "application/json;charset=utf-8"
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const date = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `ma-cave-sauvegarde-${date}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    alert(`Sauvegarde créée : ${currentWines.length} fiche(s) de vin et ${currentHistory.length} entrée(s) d'historique.`);
  } catch (error) {
    console.error("Erreur de sauvegarde :", error);
    alert("Impossible de créer la sauvegarde.");
  }
}

async function importDatabaseBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const text = await file.text();
    const backup = JSON.parse(text);

    if (!backup || backup.format !== "ma-cave-backup" ||
        backup.version !== 1 || !Array.isArray(backup.wines) ||
        !Array.isArray(backup.history)) {
      throw new Error("Format de sauvegarde non reconnu.");
    }

    const validWines = backup.wines.every(w =>
      w && (typeof w.id === "number" || typeof w.id === "string") &&
      typeof w.name === "string" && Number.isFinite(Number(w.quantity))
    );
    const validHistory = backup.history.every(item =>
      item && (typeof item.id === "number" || typeof item.id === "string") &&
      typeof item.name === "string"
    );

    if (!validWines || !validHistory) {
      throw new Error("Certaines données du fichier sont invalides.");
    }

    const date = backup.exportedAt
      ? new Date(backup.exportedAt).toLocaleString("fr-FR")
      : "date inconnue";

    const confirmed = confirm(
      `ATTENTION : cette opération va REMPLACER toutes les données actuellement dans l'application.\n\n` +
      `Fichier : ${file.name}\nSauvegarde du : ${date}\n` +
      `${backup.wines.length} fiche(s) de vin et ${backup.history.length} entrée(s) d'historique.\n\n` +
      `Les données actuelles seront effacées et remplacées par celles du fichier. Continuer ?`
    );
    if (!confirmed) return;

    // Remplacement atomique : si une écriture échoue, IndexedDB annule la transaction.
    await new Promise((resolve, reject) => {
      const transaction = db.transaction(["wines", "history"], "readwrite");
      const wineStore = transaction.objectStore("wines");
      const historyStore = transaction.objectStore("history");

      wineStore.clear();
      historyStore.clear();
      backup.wines.forEach(wine => {
        const cleanWine = wine.locationVersion === 2
          ? wine
          : { ...wine, locations: Array(Math.max(0, Number(wine.quantity) || 0)).fill(null), location: "", locationVersion: 2 };
        wineStore.put(cleanWine);
      });
      backup.history.forEach(item => historyStore.put(item));

      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error || new Error("Import annulé."));
    });

    localStorage.setItem("demoLoaded", "true");
    wines = await getAll("wines");
    history = await getAll("history");
    renderWines();
    alert("Import terminé. Votre base de données a été remplacée avec succès.");
  } catch (error) {
    console.error("Erreur d'import :", error);
    alert("Import impossible : " + (error.message || "fichier invalide"));
  } finally {
    // Permet de sélectionner à nouveau le même fichier si nécessaire.
    event.target.value = "";
  }
}

/* Recherche avancée de Ma Cave
   Ce fichier complète app.js sans modifier IndexedDB ni les fiches existantes. */
(() => {
  const filterState = {
    color: new Set(),
    grape: new Set(),
    vintage: new Set(),
    region: new Set(),
    location: new Set()
  };

  let activeFilterField = null;

  const fields = [
    { key: "color", label: "Couleur", get: w => w.color },
    { key: "grape", label: "Cépage/Appellation", get: w => w.grape },
    { key: "vintage", label: "Millésime", get: w => w.vintage },
    { key: "region", label: "Région", get: w => w.region },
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
        <button type="button" id="clearAdvancedFilters" class="filter-clear">Effacer les filtres</button>
        <span id="advancedFilterCount" class="muted" aria-live="polite"></span>
      </div>`;
    const searchRow = document.getElementById("searchInput")?.parentElement;
    if (searchRow) searchRow.insertAdjacentElement("afterend", panel);

    panel.querySelector("#closeAdvancedFilters").addEventListener("click", () => {
      panel.hidden = true;
    });
    panel.querySelector("#clearAdvancedFilters").addEventListener("click", () => {
      activeFilterField = null;
      fields.forEach(field => filterState[field.key].clear());
      refreshAdvancedFilters();
      renderWines();
    });
    return panel;
  }

  function renderFilterGroups() {
    const panel = buildFilterPanel();
    const groups = panel.querySelector("#advancedFilterGroups");

    if (!activeFilterField) {
      groups.innerHTML = fields.map(field => {
        const selected = filterState[field.key];
        const selectedLabels = availableValues(field)
          .filter(([key]) => selected.has(key))
          .map(([, label]) => label);
        const summary = selectedLabels.length
          ? `<span class="filter-category-summary">${selectedLabels.map(escapeHTML).join(", ")}</span>`
          : '<span class="filter-category-summary muted">Toutes les valeurs</span>';

        return `
          <button type="button" class="filter-category-button" data-open-filter="${field.key}">
            <span class="filter-category-text">
              <strong>${escapeHTML(field.label)}</strong>
              ${summary}
            </span>
            <span class="filter-category-arrow" aria-hidden="true">›</span>
          </button>`;
      }).join("");

      groups.querySelectorAll("[data-open-filter]").forEach(button => {
        button.addEventListener("click", () => {
          activeFilterField = button.dataset.openFilter;
          renderFilterGroups();
        });
      });
      return;
    }

    const field = fields.find(item => item.key === activeFilterField);
    if (!field) {
      activeFilterField = null;
      renderFilterGroups();
      return;
    }

    const values = availableValues(field);
    const selected = filterState[field.key];
    const choices = values.map(([key, label]) => `
      <label class="filter-option">
        <input type="checkbox" data-filter="${field.key}" value="${escapeHTML(key)}"
          ${selected.has(key) ? "checked" : ""}>
        <span>${escapeHTML(label)}</span>
      </label>`).join("");

    groups.innerHTML = `
      <button type="button" class="filter-back-button" id="backToFilterCategories">
        ‹ Tous les critères
      </button>
      <div class="filter-values-heading">
        <strong>${escapeHTML(field.label)}</strong>
        <span class="muted">${selected.size ? `${selected.size} sélectionné(s)` : "Aucune sélection"}</span>
      </div>
      <div class="filter-options">
        ${choices || '<span class="filter-empty">Aucune valeur disponible</span>'}
      </div>`;

    groups.querySelector("#backToFilterCategories").addEventListener("click", () => {
      activeFilterField = null;
      renderFilterGroups();
    });

    groups.querySelectorAll('input[type="checkbox"][data-filter]').forEach(input => {
      input.addEventListener("change", () => {
        const key = input.dataset.filter;
        if (input.checked) filterState[key].add(input.value);
        else filterState[key].delete(input.value);
        refreshAdvancedFilters();
        renderWines();
      });
    });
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
        w.name, w.region, w.grape, w.vintage,
        w.color, getWineLocationsText(w), w.comments
      ].join(" "));

      const matchesText = searchWords.every(word => searchableText.includes(word));
      const matchesFilters = fields.every(field => {
        const selected = filterState[field.key];
        return selected.size === 0 || selected.has(norm(field.get(w)));
      });
      return matchesText && matchesFilters;
    });

    // Compteur des bouteilles affichées
    const wineCountElement = document.getElementById("wineCount");
    if (wineCountElement) {
       wineCountElement.textContent = filtered.length;
    }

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
      activeFilterField = null;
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
