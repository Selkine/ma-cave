const DB_NAME = "MaCaveDB";
const DB_VERSION = 1;

let db;
let wines = [];
let history = [];
let editingId = null;
let barcodeScanner = null;
let barcodeLookupInProgress = false;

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

  document.querySelector("#wineModal h2").textContent =
    "Ajouter un vin";

  document.getElementById("wineModal").showModal();
}

function closeModal() {
  document.getElementById("wineModal").close();
}

// 5 bis. SCANNER UN CODE-BARRES AVEC ZXING-WASM ET RECHERCHER LE VIN

async function openBarcodeScanner() {
  const modal = document.getElementById("barcodeModal");
  const status = document.getElementById("barcodeStatus");
  const reader = document.getElementById("barcodeReader");

  if (!modal || !status || !reader) {
    alert("Le scanner n'est pas disponible dans cette version de Ma Cave.");
    return;
  }

  barcodeLookupInProgress = false;
  status.textContent = "Préparation de la caméra...";
  reader.innerHTML = "";
  modal.showModal();

  if (!window.Html5Qrcode) {
    try {
      await loadBarcodeLibrary();
    } catch (error) {
      console.error("Chargement du scanner impossible :", error);
      status.textContent = "Impossible de charger le scanner. Vérifiez votre connexion Internet.";
      return;
    }
  }

  try {
    barcodeScanner = new Html5Qrcode("barcodeReader", {
      formatsToSupport: [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E
      ],
      // Le décodeur ZXing-WASM est chargé depuis le CDN par défaut.
      // Cela évite d'ajouter un fichier WASM au dépôt GitHub.
      zxingWasm: {
        loadMode: "cdn"
      },
      videoConstraints: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 }
      },
      verbose: false
    });

    status.textContent =
      "Autorisez l'accès à la caméra, puis placez le code-barres face à l'objectif. Essayez de garder l'étiquette aussi droite que possible.";

    await barcodeScanner.start(
      { facingMode: "environment" },
      { fps: 10 },
      async decodedText => {
        if (barcodeLookupInProgress) return;

        barcodeLookupInProgress = true;
        const code = String(decodedText).trim();

        await stopBarcodeScanner();

        status.textContent = "Code détecté : " + code + ". Recherche du vin...";
        await lookupWineBarcode(code);
      },
      () => {
        // Les erreurs de lecture image par image sont normales.
      }
    );

  } catch (error) {
    console.error("Démarrage de la caméra impossible :", error);
    status.textContent =
      "Impossible d'ouvrir la caméra ou de démarrer le décodeur. Vérifiez l'autorisation caméra de Safari et votre connexion Internet.";
    barcodeLookupInProgress = false;
    await stopBarcodeScanner();
  }
}

function loadBarcodeLibrary() {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-barcode-library="true"]');

    if (existing) {
      if (window.Html5Qrcode) {
        resolve();
      } else {
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", reject, { once: true });
      }
      return;
    }

    const script = document.createElement("script");
    script.src =
      "https://cdn.jsdelivr.net/npm/@taluks/html5-qrcode@2.4.0/minified/html5-qrcode.min.js";
    script.async = true;
    script.dataset.barcodeLibrary = "true";
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

async function stopBarcodeScanner() {
  if (!barcodeScanner) return;

  try {
    if (barcodeScanner.isScanning) {
      await barcodeScanner.stop();
    }
    barcodeScanner.clear();
  } catch (error) {
    console.warn("Arrêt du scanner :", error);
  } finally {
    barcodeScanner = null;
  }
}

async function closeBarcodeScanner() {
  await stopBarcodeScanner();

  const modal = document.getElementById("barcodeModal");
  if (modal?.open) modal.close();

  barcodeLookupInProgress = false;
}

async function lookupWineBarcode(code) {
  const status = document.getElementById("barcodeStatus");

  if (!/^\d{8,14}$/.test(code)) {
    status.textContent =
      "Le code lu ne ressemble pas à un code-barres de produit. Tu peux réessayer.";
    barcodeLookupInProgress = false;
    return;
  }

  try {
    const url =
      "https://world.openfoodfacts.org/api/v2/product/" +
      encodeURIComponent(code) +
      ".json?fields=product_name,product_name_fr,generic_name,generic_name_fr,brands";

    const response = await fetch(url);
    if (!response.ok) throw new Error("Réponse serveur : " + response.status);

    const result = await response.json();

    if (result.status !== 1 || !result.product) {
      await closeBarcodeScanner();
      alert(
        "Ce code-barres n'a pas été trouvé dans Open Food Facts. Tu peux compléter la fiche manuellement."
      );
      openModal();
      return;
    }

    const product = result.product;
    const productName =
      product.product_name_fr ||
      product.product_name ||
      product.generic_name_fr ||
      product.generic_name ||
      "";

    const form = document.getElementById("wineForm");

    form.reset();
    editingId = null;

    form.elements.name.value = productName.trim();
    form.elements.domain.value = product.brands || "";

    // La base de données ne permet pas de déduire sûrement
    // région, millésime ou couleur.
    form.elements.region.value = "";
    form.elements.vintage.value = "";
    form.elements.color.value = "";
    form.elements.quantity.value = 1;
    form.elements.location.value = "";
    form.elements.endDate.value = "";
    form.elements.comments.value =
      "Code-barres : " + code +
      "\nSource : Open Food Facts. Informations à vérifier.";
    form.elements.photo.value = "";

    document.querySelector("#wineModal h2").textContent =
      "Vérifier le vin scanné";

    await closeBarcodeScanner();
    document.getElementById("wineModal").showModal();

    if (!productName.trim()) {
      alert(
        "Le produit a été trouvé, mais son nom n'est pas renseigné. Complète la fiche avant de l'enregistrer."
      );
    }

  } catch (error) {
    console.error("Recherche Open Food Facts impossible :", error);

    await closeBarcodeScanner();

    alert(
      "La recherche en ligne a échoué. Vérifie ta connexion Internet. Tu peux saisir le vin manuellement."
    );

    openModal();
  }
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

function winePhoto(photo) {
  return photo
    ? `<img class="wine-photo" src="${photo}" alt="Photo de la bouteille">`
    : `<div class="wine-placeholder">🍷</div>`;
}

function wineCard(w) {
  const photo = winePhoto(w.photo);

  return `
    <article class="wine-card">
      <button class="wine-icon-button delete-icon"
        onclick="deleteWine(${w.id})"
        aria-label="Supprimer ce vin"
        title="Supprimer">
        🗑
      </button>

      <button class="wine-icon-button edit-icon"
        onclick="editWine(${w.id})"
        aria-label="Modifier ce vin"
        title="Modifier">
        ✏️
      </button>

      ${photo}

      <div class="wine-info">
        <h3>${escapeHTML(w.name)}</h3>
        <p>${escapeHTML(w.domain)} · ${escapeHTML(w.vintage || "Sans millésime")}</p>
        <p>${escapeHTML(w.region)} · ${escapeHTML(w.color)}</p>
        <p>📍 ${escapeHTML(w.location || "Emplacement non défini")}</p>
        <p><strong>${w.quantity} bouteille(s)</strong></p>

        ${w.endDate ? `
          <p>Garde jusqu'au : ${escapeHTML(w.endDate)}</p>
        ` : ""}

        ${w.comments ? `
          <p class="wine-comments"><strong>Note :</strong><br>${escapeHTML(w.comments).replace(/\n/g, "<br>")}</p>
        ` : ""}

        <div class="wine-actions">
          <button onclick="consumeWine(${w.id})"
            ${w.quantity <= 0 ? "disabled" : ""}>
            Consommée
          </button>
        </div>
      </div>
    </article>
  `;
}

function normalizeSearch(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function renderWines() {
  if (!db) return;

  const searchInput = document.getElementById("searchInput");
  const search = normalizeSearch(searchInput?.value || "");
  const searchWords = search.split(" ").filter(Boolean);

  const filtered = wines.filter(w => {
    const searchableText = normalizeSearch([
      w.name,
      w.domain,
      w.region,
      w.vintage,
      w.color,
      w.location,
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
      domain: data.get("domain"),
      region: data.get("region"),
      vintage: data.get("vintage"),
      color: data.get("color"),
      quantity: Number(data.get("quantity")),
      location: data.get("location"),
      endDate: data.get("endDate"),
      comments: (data.get("comments") || "").trim(),
      photo
    };

    if (!wine.name || !Number.isInteger(wine.quantity) ||
        wine.quantity < 1) {
      alert(
        "Vérifiez le nom et la quantité : elle doit être au moins égale à 1."
      );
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
    "name", "domain", "region", "vintage",
    "color", "quantity", "location", "endDate", "comments"
  ]) {
    form.elements[field].value = wine[field] ?? "";
  }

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

async function consumeWine(id) {
  const wine = wines.find(w => w.id === id);

  if (!wine || wine.quantity <= 0) return;

  if (!confirm(
    "Confirmer la consommation d'une bouteille de " + wine.name + " ?"
  )) return;

  const remainingQuantity = wine.quantity - 1;

  // Chaque bouteille consommée reçoit sa propre entrée d'historique.
  // La photo est copiée dans l'historique avant toute suppression de l'inventaire.
  const record = {
    id: Date.now(),
    wineId: wine.id,
    name: wine.name,
    domain: wine.domain,
    region: wine.region,
    vintage: wine.vintage,
    color: wine.color,
    location: wine.location,
    endDate: wine.endDate,
    photo: wine.photo || "",
    date: new Date().toISOString(),
    quantity: 1
  };

  try {
    // L'ajout à l'historique et la mise à jour/suppression de l'inventaire
    // sont effectués dans une seule transaction.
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
          quantity: remainingQuantity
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
    alert(
      "Erreur lors de la consommation. Aucune modification n'a été confirmée."
    );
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
    const photo = winePhoto(item.photo);

    const details = [
      item.domain,
      item.region,
      item.color,
      item.location ? `Emplacement : ${item.location}` : ""
    ].filter(Boolean).map(escapeHTML).join(" · ");

    const date = new Date(item.date);
    const formattedDate = Number.isNaN(date.getTime())
      ? "Date inconnue"
      : date.toLocaleDateString("fr-FR");

    return `
      <article class="wine-card">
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
          status.textContent =
            "Mise à jour téléchargée ! Recharger l'application ?";

          if (confirm(
            "Une mise à jour est disponible. Voulez-vous recharger Ma Cave ?"
          )) {
            window.location.reload();
          }
        } else {
          status.textContent = "Votre application est déjà à jour.";
        }
      }

      if (event.data?.type === "UPDATE_ERROR") {
        navigator.serviceWorker.removeEventListener("message", handleMessage);
        status.textContent =
          "Erreur pendant la recherche. Vérifiez votre connexion Internet.";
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
