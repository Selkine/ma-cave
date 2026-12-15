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


// 5 bis. PHOTOGRAPHIER, RECADRER ET RECHERCHER LE VIN

let barcodePhotoScanner = null;
let barcodeCropper = null;
let barcodePhotoFile = null;

function openBarcodeScanner() {
  const modal = document.getElementById("barcodeModal");
  const status = document.getElementById("barcodeStatus");
  const input = document.getElementById("barcodePhotoInput");

  if (!modal || !status || !input) {
    alert("La photographie du code-barres n'est pas disponible.");
    return;
  }

  destroyBarcodeCropper();
  input.value = "";
  document.getElementById("barcodeCropArea").style.display = "none";
  status.textContent = "Appuie sur « Prendre une photo » pour photographier l'étiquette.";
  modal.showModal();
}

async function closeBarcodeScanner() {
  destroyBarcodeCropper();

  const modal = document.getElementById("barcodeModal");
  if (modal?.open) modal.close();

  const reader = document.getElementById("barcodeReader");
  if (reader) reader.innerHTML = "";

  barcodeLookupInProgress = false;
  barcodePhotoScanner = null;
  barcodePhotoFile = null;
}

function destroyBarcodeCropper() {
  if (barcodeCropper) {
    try { barcodeCropper.destroy(); } catch (error) {}
    barcodeCropper = null;
  }
}

function loadBarcodeLibrary() {
  return new Promise((resolve, reject) => {
    if (window.Html5Qrcode) {
      resolve();
      return;
    }

    const existing = document.querySelector('script[data-barcode-library="true"]');
    if (existing) {
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener("error", reject, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js";
    script.async = true;
    script.dataset.barcodeLibrary = "true";
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

function loadCropperLibrary() {
  return new Promise((resolve, reject) => {
    if (window.Cropper) {
      resolve();
      return;
    }

    if (!document.querySelector('link[data-cropper-css="true"]')) {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = "https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.6.2/cropper.min.css";
      css.dataset.cropperCss = "true";
      document.head.appendChild(css);
    }

    const existing = document.querySelector('script[data-cropper-library="true"]');
    if (existing) {
      existing.addEventListener("load", resolve, { once: true });
      existing.addEventListener("error", reject, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://cdnjs.cloudflare.com/ajax/libs/cropperjs/1.6.2/cropper.min.js";
    script.async = true;
    script.dataset.cropperLibrary = "true";
    script.onload = resolve;
    script.onerror = reject;
    document.head.appendChild(script);
  });
}

async function prepareBarcodeCrop(event) {
  const input = event.target;
  const file = input.files?.[0];
  const status = document.getElementById("barcodeStatus");
  const cropArea = document.getElementById("barcodeCropArea");
  const imageElement = document.getElementById("barcodeCropImage");

  if (!file) return;

  if (!file.type.startsWith("image/")) {
    status.textContent = "Le fichier sélectionné n'est pas une image.";
    input.value = "";
    return;
  }

  if (file.size > 15 * 1024 * 1024) {
    status.textContent = "La photo est trop volumineuse. Essaie une photo plus légère.";
    input.value = "";
    return;
  }

  destroyBarcodeCropper();
  barcodePhotoFile = file;
  status.textContent = "Préparation du recadrage…";

  try {
    await loadCropperLibrary();

    const imageUrl = URL.createObjectURL(file);
    imageElement.onload = () => {
      cropArea.style.display = "block";

      barcodeCropper = new Cropper(imageElement, {
        viewMode: 1,
        dragMode: "crop",
        autoCropArea: 0.65,
        responsive: true,
        background: false,
        movable: true,
        zoomable: true,
        zoomOnTouch: true,
        zoomOnWheel: true,
        rotatable: true,
        scalable: false,
        guides: true,
        center: true,
        highlight: true,
        cropBoxMovable: true,
        cropBoxResizable: true,
        toggleDragModeOnDblclick: false,
        ready() {
          status.textContent =
            "Ajuste le cadre autour du code : inclus toutes les barres et les chiffres, puis appuie sur « Analyser le code recadré ».";
        }
      });
    };

    imageElement.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      status.textContent = "Impossible d'ouvrir cette photo. Essaie d'en prendre une autre.";
    };

    imageElement.src = imageUrl;
  } catch (error) {
    console.error("Chargement du recadrage impossible :", error);
    status.textContent = "Impossible de charger l'outil de recadrage. Vérifie ta connexion Internet.";
  }
}

async function analyzeCroppedBarcodePhoto() {
  const status = document.getElementById("barcodeStatus");
  const reader = document.getElementById("barcodeReader");

  if (!barcodeCropper || barcodeLookupInProgress) {
    status.textContent = "Prends d'abord une photo et attends l'apparition du cadre de recadrage.";
    return;
  }

  barcodeLookupInProgress = true;
  status.textContent = "Préparation de la zone recadrée…";
  reader.innerHTML = "";

  try {
    const croppedCanvas = barcodeCropper.getCroppedCanvas({
      maxWidth: 2400,
      maxHeight: 1800,
      imageSmoothingEnabled: true,
      imageSmoothingQuality: "high"
    });

    if (!croppedCanvas || croppedCanvas.width < 20 || croppedCanvas.height < 20) {
      throw new Error("Zone recadrée trop petite");
    }

    const variants = await createBarcodePhotoVariants(croppedCanvas);
    await loadBarcodeLibrary();

    barcodePhotoScanner = new Html5Qrcode("barcodeReader", {
      formatsToSupport: [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E
      ],
      verbose: false
    });

    let decodedCode = null;

    for (let i = 0; i < variants.length; i++) {
      status.textContent = "Analyse du recadrage : essai " +
        (i + 1) + " sur " + variants.length + "…";

      try {
        const result = await barcodePhotoScanner.scanFile(variants[i], false);
        if (result) {
          decodedCode = String(result).trim();
          break;
        }
      } catch (error) {
        // On poursuit avec la variante suivante.
      }
    }

    try { barcodePhotoScanner.clear(); } catch (error) {}
    barcodePhotoScanner = null;
    reader.innerHTML = "";

    if (!decodedCode) {
      status.textContent =
        "Code non reconnu. Essaie d'élargir légèrement le cadre pour inclure les marges blanches autour du code, puis relance l'analyse.";
      barcodeLookupInProgress = false;
      return;
    }

    status.textContent = "Code détecté : " + decodedCode + ". Recherche du vin…";
    await lookupWineBarcode(decodedCode);

  } catch (error) {
    console.error("Analyse du code recadré impossible :", error);
    if (barcodePhotoScanner) {
      try { barcodePhotoScanner.clear(); } catch (e) {}
      barcodePhotoScanner = null;
    }
    reader.innerHTML = "";
    status.textContent = "Impossible d'analyser cette zone. Essaie un autre recadrage.";
    barcodeLookupInProgress = false;
  }
}

async function createBarcodePhotoVariants(sourceCanvas) {
  const maxDimension = 2400;
  const scale = Math.min(1, maxDimension / Math.max(sourceCanvas.width, sourceCanvas.height));
  const width = Math.max(1, Math.round(sourceCanvas.width * scale));
  const height = Math.max(1, Math.round(sourceCanvas.height * scale));

  const baseCanvas = document.createElement("canvas");
  baseCanvas.width = width;
  baseCanvas.height = height;

  const baseContext = baseCanvas.getContext("2d", { willReadFrequently: true });
  baseContext.drawImage(sourceCanvas, 0, 0, width, height);

  const variants = [];
  variants.push(await canvasToFile(baseCanvas, "barcode-original.jpg"));

  const grayCanvas = document.createElement("canvas");
  grayCanvas.width = width;
  grayCanvas.height = height;
  const grayContext = grayCanvas.getContext("2d", { willReadFrequently: true });
  grayContext.drawImage(baseCanvas, 0, 0);

  const imageData = grayContext.getImageData(0, 0, width, height);
  const pixels = imageData.data;

  for (let i = 0; i < pixels.length; i += 4) {
    const gray = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
    const contrast = Math.max(0, Math.min(255, (gray - 128) * 1.45 + 128));
    pixels[i] = contrast;
    pixels[i + 1] = contrast;
    pixels[i + 2] = contrast;
  }

  grayContext.putImageData(imageData, 0, 0);
  variants.push(await canvasToFile(grayCanvas, "barcode-contrast.jpg"));

  const bwCanvas = document.createElement("canvas");
  bwCanvas.width = width;
  bwCanvas.height = height;
  const bwContext = bwCanvas.getContext("2d", { willReadFrequently: true });
  bwContext.drawImage(grayCanvas, 0, 0);

  const bwData = bwContext.getImageData(0, 0, width, height);
  for (let i = 0; i < bwData.data.length; i += 4) {
    const value = bwData.data[i] < 165 ? 0 : 255;
    bwData.data[i] = value;
    bwData.data[i + 1] = value;
    bwData.data[i + 2] = value;
  }
  bwContext.putImageData(bwData, 0, 0);
  variants.push(await canvasToFile(bwCanvas, "barcode-black-white.jpg"));

  variants.push(await rotateCanvasToFile(baseCanvas, 90, "barcode-rotate-90.jpg"));
  variants.push(await rotateCanvasToFile(baseCanvas, 270, "barcode-rotate-270.jpg"));

  return variants;
}

function canvasToFile(canvas, filename) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) {
        reject(new Error("Conversion de l'image impossible"));
        return;
      }
      resolve(new File([blob], filename, { type: "image/jpeg" }));
    }, "image/jpeg", 0.95);
  });
}

function rotateCanvasToFile(sourceCanvas, degrees, filename) {
  const canvas = document.createElement("canvas");
  const sideways = degrees === 90 || degrees === 270;

  canvas.width = sideways ? sourceCanvas.height : sourceCanvas.width;
  canvas.height = sideways ? sourceCanvas.width : sourceCanvas.height;

  const context = canvas.getContext("2d");
  context.translate(canvas.width / 2, canvas.height / 2);
  context.rotate(degrees * Math.PI / 180);
  context.drawImage(sourceCanvas, -sourceCanvas.width / 2, -sourceCanvas.height / 2);

  return canvasToFile(canvas, filename);
}

function extractWineVintage(text) {
  const match = String(text || "").match(/\b(19[5-9]\d|20[0-3]\d)\b/);
  return match ? match[1] : "";
}

function normalizeWineColour(value) {
  const colour = String(value || "").trim().toLowerCase();

  if (!colour) return "";

  if (colour.includes("red") || colour.includes("rouge")) return "Rouge";
  if (colour.includes("white") || colour.includes("blanc")) return "Blanc";
  if (colour.includes("ros") ) return "Rosé";
  if (colour.includes("orange")) return "Orange";

  return "";
}

async function lookupWineInELID(wineText, vintage) {
  if (!wineText || !wineText.trim()) return null;

  try {
    const matchResponse = await fetch("https://elid.wine/api/v1/match", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Accept": "application/json"
      },
      body: JSON.stringify({
        raw: wineText.trim(),
        top_n: 3
      })
    });

    if (!matchResponse.ok) {
      throw new Error("ELID match : " + matchResponse.status);
    }

    const matchResult = await matchResponse.json();
    const candidates = Array.isArray(matchResult.data) ? matchResult.data : [];
    const best = candidates[0];

    // Le score est un indice de classement, pas une probabilité.
    // On ne remplit les champs que si la correspondance est suffisamment forte.
    if (!best || typeof best.score !== "number" || best.score < 0.75 || !best.elid) {
      return null;
    }

    const wineResponse = await fetch(
      "https://elid.wine/api/v1/wines/" + encodeURIComponent(best.elid),
      { headers: { "Accept": "application/json" } }
    );

    if (!wineResponse.ok) {
      throw new Error("ELID fiche vin : " + wineResponse.status);
    }

    const wineResult = await wineResponse.json();
    const data = wineResult.data || {};

    // Le millésime n'est retenu que s'il est présent explicitement
    // dans le nom récupéré et s'il existe dans les faits de cette fiche.
    let confirmedVintage = "";
    if (vintage && Array.isArray(data.facts)) {
      const fact = data.facts.find(item => String(item.vintage) === String(vintage));
      if (fact) confirmedVintage = String(fact.vintage);
    }

    return {
      name: data.display_name || best.display_name || "",
      domain: data.producer_name || best.producer_name || "",
      region: data.region || "",
      color: normalizeWineColour(data.colour || data.type || ""),
      vintage: confirmedVintage,
      score: best.score
    };

  } catch (error) {
    // Si ELID est indisponible ou inaccessible, Open Food Facts reste utilisable.
    console.warn("Recherche complémentaire ELID indisponible :", error);
    return null;
  }
}

async function lookupWineBarcode(code) {
  const status = document.getElementById("barcodeStatus");

  if (!/^\d{8,14}$/.test(code)) {
    status.textContent = "Le code lu ne ressemble pas à un code-barres de produit.";
    barcodeLookupInProgress = false;
    return;
  }

  try {
    const fields = [
      "product_name",
      "product_name_fr",
      "generic_name",
      "generic_name_fr",
      "brands",
      "categories",
      "categories_tags",
      "labels",
      "origins",
      "countries"
    ].join(",");

    const url = "https://world.openfoodfacts.org/api/v2/product/" +
      encodeURIComponent(code) +
      ".json?fields=" + encodeURIComponent(fields);

    const response = await fetch(url);
    if (!response.ok) throw new Error("Réponse serveur : " + response.status);

    const result = await response.json();

    if (result.status !== 1 || !result.product) {
      await closeBarcodeScanner();
      alert("Ce code-barres n'a pas été trouvé dans Open Food Facts. Tu peux compléter la fiche manuellement.");
      openModal();
      return;
    }

    const product = result.product;
    const productName = (
      product.product_name_fr ||
      product.product_name ||
      product.generic_name_fr ||
      product.generic_name ||
      ""
    ).trim();

    const brand = String(product.brands || "").trim();
    const explicitVintage = extractWineVintage(productName);

    // Première recherche : la base généraliste.
    // Deuxième recherche : une base spécialisée dans le vin.
    status.textContent = "Produit trouvé. Recherche des informations complémentaires sur le vin…";

    const wineText = [brand, productName].filter(Boolean).join(" ");
    const wineDetails = await lookupWineInELID(wineText, explicitVintage);

    const form = document.getElementById("wineForm");
    form.reset();
    editingId = null;

    form.elements.name.value =
      wineDetails?.name || productName;

    form.elements.domain.value =
      wineDetails?.domain || brand;

    form.elements.region.value =
      wineDetails?.region || "";

    form.elements.vintage.value =
      wineDetails?.vintage || "";

    form.elements.color.value =
      wineDetails?.color || "";

    form.elements.quantity.value = 1;
    form.elements.location.value = "";
    form.elements.endDate.value = "";
    form.elements.photo.value = "";

    const extraInfo = [
      "Code-barres : " + code,
      "Source initiale : Open Food Facts",
      wineDetails
        ? "Correspondance vin : ELID.wine (score " +
          wineDetails.score.toFixed(2) + ")"
        : "Recherche ELID.wine : aucune correspondance suffisamment fiable",
      "Informations à vérifier avant enregistrement."
    ];

    if (product.categories) {
      extraInfo.push("Catégories Open Food Facts : " + product.categories);
    }
    if (product.origins) {
      extraInfo.push("Origine indiquée : " + product.origins);
    }
    if (product.labels) {
      extraInfo.push("Labels : " + product.labels);
    }

    form.elements.comments.value = extraInfo.join("\n");

    document.querySelector("#wineModal h2").textContent =
      "Vérifier le vin scanné";

    await closeBarcodeScanner();
    document.getElementById("wineModal").showModal();

    if (!productName.trim()) {
      alert("Le produit a été trouvé, mais son nom n'est pas renseigné. Complète la fiche avant de l'enregistrer.");
    }

  } catch (error) {
    console.error("Recherche du vin impossible :", error);
    await closeBarcodeScanner();
    alert("La recherche en ligne a échoué. Vérifie ta connexion Internet. Tu peux saisir le vin manuellement.");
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
      alert("Vérifiez le nom et la quantité : elle doit être au moins égale à 1.");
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

  if (!confirm("Confirmer la consommation d'une bouteille de " +
      wine.name + " ?")) return;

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
