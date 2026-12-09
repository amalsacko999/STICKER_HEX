const form = document.querySelector("#stickerForm");
const input = document.querySelector("#packUrl");
const statusBox = document.querySelector("#status");
const packArea = document.querySelector("#packArea");
const grid = document.querySelector("#stickerGrid");
const loadBtn = document.querySelector("#loadBtn");

let currentPack = null;
let selected = new Set();

/* AFFICHAGE DES MESSAGES */

function setStatus(message, type = "") {
  statusBox.textContent = message;
  statusBox.className = "status " + type;
}

/* LECTURE JSON SÉCURISÉE */

async function readJson(response) {
  const text = await response.text();

  if (!text.trim()) {
    throw new Error("EMPTY_RESPONSE");
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      "Le serveur a renvoyé une réponse JSON invalide."
    );
  }
}

/* NOUVELLES TENTATIVES AUTOMATIQUES */

async function fetchJsonWithRetry(url, attempts = 3) {
  let lastError;

  for (let i = 0; i < attempts; i++) {
    try {
      const response = await fetch(url, {
        cache: "no-store"
      });

      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(
          data.error || "Erreur du serveur."
        );
      }

      return data;

    } catch (error) {
      lastError = error;

      console.error(
        `Tentative ${i + 1}/${attempts} :`,
        error
      );

      if (i < attempts - 1) {
        await new Promise(resolve =>
          setTimeout(resolve, 2000 * (i + 1))
        );
      }
    }
  }

  if (lastError?.message === "EMPTY_RESPONSE") {
    throw new Error(
      "Render n'a pas renvoyé de données après 3 tentatives. Vérifie les journaux du serveur."
    );
  }

  throw lastError;
}

/* VALIDATION DU LIEN TELEGRAM */

function validTelegramLink(value) {
  try {
    const url = new URL(value);

    if (
      ![
        "t.me",
        "telegram.me",
        "www.t.me"
      ].includes(url.hostname)
    ) {
      return null;
    }

    const match = url.pathname.match(
      /^\/addstickers\/([A-Za-z0-9_]+)\/?$/
    );

    return match ? match[1] : null;

  } catch {
    return null;
  }
}

/* CHARGEMENT DU PACK */

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = validTelegramLink(
    input.value.trim()
  );

  if (!name) {
    setStatus(
      "Lien Telegram invalide. Vérifie ton lien.",
      "error"
    );
    return;
  }

  loadBtn.disabled = true;
  loadBtn.textContent = "Chargement…";

  packArea.classList.add("hidden");

  setStatus(
    "Connexion à Telegram et chargement du pack…"
  );

  try {
    const data = await fetchJsonWithRetry(
      `/api/stickers/${encodeURIComponent(name)}`
    );

    if (!Array.isArray(data.stickers)) {
      throw new Error(
        "Le serveur n'a pas fourni la liste des stickers."
      );
    }

    currentPack = data;

    selected = new Set(
      data.stickers.map((_, index) => index)
    );

    renderPack();

    setStatus(
      "Pack chargé. Chargement des aperçus…",
      "success"
    );

  } catch (error) {
    console.error("Erreur de chargement :", error);

    setStatus(error.message, "error");

  } finally {
    loadBtn.disabled = false;
    loadBtn.innerHTML = 'Charger <span>→</span>';
  }
});

/* AFFICHAGE DES STICKERS */

function renderPack() {
  document.querySelector("#packTitle").textContent =
    currentPack.title || currentPack.name;

  document.querySelector("#packCount").textContent =
    `${currentPack.stickers.length} sticker(s) disponible(s), statiques et/ou animés`;

  grid.innerHTML = "";

  currentPack.stickers.forEach((sticker, index) => {
    const label = document.createElement("label");

    label.className = "sticker selected";

    const checkbox = document.createElement("input");

    checkbox.type = "checkbox";
    checkbox.checked = selected.has(index);

    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        selected.add(index);
      } else {
        selected.delete(index);
      }

      label.classList.toggle(
        "selected",
        checkbox.checked
      );

      updateCount();
    });

    const image = document.createElement("img");

    image.alt = `Sticker ${index + 1}`;
    image.loading = "lazy";

    image.src = sticker.preview.startsWith("/")
      ? sticker.preview
      : "/" + sticker.preview;

    image.onerror = () => {
      image.alt = "Aperçu indisponible";
      image.classList.add("image-error");
    };

    const type = document.createElement("span");

    type.className = "sticker-type";

    type.textContent =
      sticker.format === "static"
        ? "STATIQUE"
        : "ANIMÉ";

    label.append(
      checkbox,
      image,
      type
    );

    grid.append(label);
  });

  packArea.classList.remove("hidden");

  updateCount();
}

/* COMPTEUR DE SÉLECTION */

function updateCount() {
  document.querySelector("#selectionCount").textContent =
    `${selected.size} / ${currentPack.stickers.length} sticker(s) sélectionné(s)`;
}

/* TOUT SÉLECTIONNER */

document.querySelector("#selectAll").addEventListener(
  "click",
  () => {
    if (!currentPack) return;

    selected = new Set(
      currentPack.stickers.map(
        (_, index) => index
      )
    );

    renderPack();
  }
);

/* TÉLÉCHARGEMENT ZIP */

document.querySelector("#downloadBtn").addEventListener(
  "click",
  async () => {
    if (!currentPack || selected.size === 0) {
      setStatus(
        "Sélectionne au moins un sticker.",
        "error"
      );
      return;
    }

    const button = document.querySelector("#downloadBtn");

    button.disabled = true;
    button.textContent = "Préparation…";

    setStatus(
      "Conversion des stickers et création du ZIP…"
    );

    try {
      const response = await fetch("/api/download", {
        method: "POST",

        headers: {
          "Content-Type": "application/json"
        },

        body: JSON.stringify({
          setName: currentPack.name,
          indices: [...selected]
        })
      });

      if (!response.ok) {
        const data = await readJson(response);

        throw new Error(
          data.error || "Échec du téléchargement."
        );
      }

      const blob = await response.blob();

      if (!blob.size) {
        throw new Error(
          "Le fichier ZIP reçu est vide."
        );
      }

      const url = URL.createObjectURL(blob);

      const link = document.createElement("a");

      link.href = url;

      link.download =
        `${safeName(currentPack.title)}-stickers.zip`;

      document.body.appendChild(link);

      link.click();

      link.remove();

      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 5000);

      setStatus(
        "Téléchargement terminé.",
        "success"
      );

    } catch (error) {
      console.error(
        "Erreur de téléchargement :",
        error
      );

      setStatus(error.message, "error");

    } finally {
      button.disabled = false;

      button.innerHTML =
        'Télécharger ZIP <span>↓</span>';
    }
  }
);

/* NOM DE FICHIER SÉCURISÉ */

function safeName(value) {
  return (value || "telegram-pack")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9-_]+/gi, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 50) || "telegram-pack";
}
