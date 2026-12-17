// Configuración de proveedores de noticias (AJAX / Fetch API)
const CONFIG = {
  // Obtén tu clave gratuita en https://gnews.io/ y reemplaza este texto:
  gnewsApiKey: "TU_API_KEY_DE_GNEWS",
  gnewsBase: "https://gnews.io/api/v4",
  spaceflightBase: "https://api.spaceflightnewsapi.net/v4/articles/",
  limite: 9,
  timeoutMs: 10000
};

// Imagen SVG de respaldo si una noticia no trae portada válida
const IMAGEN_RESPALDO = "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
     <rect width="640" height="400" fill="#e6e2d8"/>
     <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle"
           font-family="Georgia, serif" font-size="28" fill="#526068">
       Sin imagen disponible
     </text>
   </svg>`
);

// Referencias a elementos del DOM
const selectorFuente = document.getElementById("selector-fuente");
const btnActualizar = document.getElementById("btn-actualizar");
const chipsCategoria = document.querySelectorAll(".chip");
const formBuscar = document.getElementById("form-buscar");
const inputBuscar = document.getElementById("input-buscar");
const textoEstado = document.getElementById("texto-estado");
const marcaTiempo = document.getElementById("marca-tiempo");
const panelMensaje = document.getElementById("panel-mensaje");
const contenedorNoticias = document.getElementById("contenedor-noticias");
const modal = document.getElementById("modal-noticia");
const modalImagen = document.getElementById("modal-imagen");
const modalMeta = document.getElementById("modal-meta");
const modalTitulo = document.getElementById("modal-titulo");
const modalResumen = document.getElementById("modal-resumen");
const modalEnlace = document.getElementById("modal-enlace");
const btnCerrarModal = document.getElementById("btn-cerrar-modal");
const btnVolverModal = document.getElementById("btn-volver-modal");

// Estado global de la interfaz
const estado = {
  fuente: claveGNewsConfigurada() ? "gnews" : "spaceflight",
  categoria: "general",
  busqueda: "",
  cargando: false
};

function claveGNewsConfigurada() {
  const k = CONFIG.gnewsApiKey.trim();
  return k !== "" && k !== "TU_API_KEY_DE_GNEWS";
}

function esUrlSegura(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

// Construye la URL REST según la API elegida y los filtros activos
function construirUrl() {
  if (estado.fuente === "gnews") {
    const params = new URLSearchParams({
      lang: "es",
      max: String(CONFIG.limite),
      apikey: CONFIG.gnewsApiKey.trim()
    });
    if (estado.busqueda) {
      params.set("q", estado.busqueda);
      return `${CONFIG.gnewsBase}/search?${params.toString()}`;
    }
    params.set("category", estado.categoria);
    return `${CONFIG.gnewsBase}/top-headlines?${params.toString()}`;
  }
  const params = new URLSearchParams({
    limit: String(CONFIG.limite),
    ordering: "-published_at"
  });
  if (estado.busqueda) params.set("search", estado.busqueda);
  return `${CONFIG.spaceflightBase}?${params.toString()}`;
}

// Normaliza el JSON de cada proveedor hacia una estructura uniforme
function normalizarArticulos(json, fuente) {
  if (fuente === "gnews") {
    const lista = Array.isArray(json?.articles) ? json.articles : [];
    return lista.map((art) => ({
      titulo: art.title || "Titular sin título",
      resumen: art.description || "Sin descripción disponible.",
      contenido: (art.content || art.description || "")
        .replace(/\[\+\d+\s+chars\]/i, "").trim(),
      url: esUrlSegura(art.url) ? art.url : "",
      imagen: esUrlSegura(art.image) ? art.image : IMAGEN_RESPALDO,
      fuente: art.source?.name || "GNews",
      autor: "",
      fecha: art.publishedAt || ""
    }));
  }
  const lista = Array.isArray(json?.results) ? json.results : [];
  return lista.map((art) => ({
    titulo: art.title || "Titular sin título",
    resumen: art.summary || "Sin resumen disponible.",
    contenido: art.summary || "Sin contenido adicional disponible.",
    url: esUrlSegura(art.url) ? art.url : "",
    imagen: esUrlSegura(art.image_url) ? art.image_url : IMAGEN_RESPALDO,
    fuente: art.news_site || "Spaceflight News",
    autor: art.authors?.[0]?.name || "",
    fecha: art.published_at || ""
  }));
}

function formatearFecha(iso) {
  if (!iso) return "Fecha no disponible";
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return "Fecha no disponible";
  return new Intl.DateTimeFormat("es-MX", {
    day: "2-digit", month: "short", year: "numeric"
  }).format(fecha);
}

// Petición asíncrona con Fetch API, control de tiempo límite y errores
async function cargarNoticias() {
  if (estado.cargando) return;
  ocultarMensaje();

  if (estado.fuente === "gnews" && !claveGNewsConfigurada()) {
    contenedorNoticias.replaceChildren();
    marcaTiempo.textContent = "";
    textoEstado.textContent = "Configuración pendiente para GNews API.";
    mostrarMensaje(
      "Falta configurar tu API key de GNews",
      "Agrega tu clave en CONFIG.gnewsApiKey o usa Spaceflight News v4.",
      "info",
      "Cargar Spaceflight News v4",
      () => {
        estado.fuente = "spaceflight";
        selectorFuente.value = "spaceflight";
        actualizarEstadoCategorias();
        cargarNoticias();
      }
    );
    return;
  }

  estado.cargando = true;
  btnActualizar.disabled = true;
  btnActualizar.classList.add("cargando");
  textoEstado.textContent = "Consultando titulares en tiempo real...";
  mostrarEsqueletos();

  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), CONFIG.timeoutMs);

  try {
    const respuesta = await fetch(construirUrl(), {
      signal: controlador.signal,
      cache: "no-store"
    });
    if (!respuesta.ok) throw new Error(traducirErrorHttp(respuesta.status));

    const datosJson = await respuesta.json();
    const articulos = normalizarArticulos(datosJson, estado.fuente);

    if (articulos.length === 0) {
      contenedorNoticias.replaceChildren();
      marcaTiempo.textContent = "";
      textoEstado.textContent = "Sin coincidencias para la consulta actual.";
      mostrarMensaje(
        "No hay noticias disponibles",
        "Prueba otra categoría, limpia la búsqueda o actualiza más tarde.",
        "info", "Reintentar", cargarNoticias
      );
      return;
    }

    renderizarNoticias(articulos);
    const nom = estado.fuente === "gnews" ? "GNews API" : "Spaceflight News v4";
    textoEstado.textContent = `${articulos.length} noticias cargadas (${nom}).`;
    marcaTiempo.textContent = "Actualizado: " + new Intl.DateTimeFormat("es-MX", {
      hour: "2-digit", minute: "2-digit", second: "2-digit"
    }).format(new Date());
  } catch (error) {
    contenedorNoticias.replaceChildren();
    marcaTiempo.textContent = "";
    const detalle = error.name === "AbortError"
      ? "La API tardó demasiado en responder (límite de 10 segundos)."
      : error.message === "Failed to fetch"
        ? "Sin conexión con el servidor. Revisa tu red o bloqueos CORS."
        : error.message;
    textoEstado.textContent = "Error al obtener los datos.";
    mostrarMensaje(
      "No se pudieron cargar las noticias", detalle,
      "error", "Reintentar", cargarNoticias
    );
  } finally {
    clearTimeout(temporizador);
    estado.cargando = false;
    btnActualizar.disabled = false;
    btnActualizar.classList.remove("cargando");
  }
}

function traducirErrorHttp(status) {
  if (status === 401 || status === 403)
    return `Acceso denegado (HTTP ${status}). Verifica tu API key.`;
  if (status === 429)
    return "Límite diario alcanzado (HTTP 429). Intenta más tarde.";
  if (status === 404)
    return "Recurso no encontrado en la API (HTTP 404).";
  if (status >= 500)
    return `Error interno del proveedor (HTTP ${status}).`;
  return `Respuesta inesperada del servidor (HTTP ${status}).`;
}

// Renderizado seguro del DOM usando createElement y textContent
function renderizarNoticias(articulos) {
  const fragmento = document.createDocumentFragment();
  articulos.forEach((art) => {
    const tarjeta = document.createElement("article");
    tarjeta.className = "tarjeta-noticia";

    const imgWrap = document.createElement("div");
    imgWrap.className = "noticia-imagen-wrap";
    const img = document.createElement("img");
    img.src = art.imagen;
    img.alt = `Imagen ilustrativa: ${art.titulo}`;
    img.loading = "lazy";
    img.addEventListener("error", () => {
      img.src = IMAGEN_RESPALDO;
    }, { once: true });
    imgWrap.appendChild(img);

    const cuerpo = document.createElement("div");
    cuerpo.className = "noticia-cuerpo";

    const meta = document.createElement("div");
    meta.className = "noticia-meta";
    const fuenteEl = document.createElement("span");
    fuenteEl.className = "badge-fuente";
    fuenteEl.textContent = art.fuente;
    const fechaEl = document.createElement("time");
    fechaEl.dateTime = art.fecha;
    fechaEl.textContent = formatearFecha(art.fecha);
    meta.append(fuenteEl, fechaEl);

    const h3 = document.createElement("h3");
    const btnTitulo = document.createElement("button");
    btnTitulo.type = "button";
    btnTitulo.className = "noticia-titulo-btn";
    btnTitulo.textContent = art.titulo;
    btnTitulo.addEventListener("click", () => abrirModal(art));
    h3.appendChild(btnTitulo);

    const resumen = document.createElement("p");
    resumen.className = "noticia-resumen";
    resumen.textContent = art.resumen.length > 150
      ? `${art.resumen.slice(0, 147)}...` : art.resumen;

    const btnLeer = document.createElement("button");
    btnLeer.type = "button";
    btnLeer.className = "btn-leer-mas";
    btnLeer.textContent = "Leer noticia completa →";
    btnLeer.addEventListener("click", () => abrirModal(art));

    cuerpo.append(meta, h3, resumen, btnLeer);
    tarjeta.append(imgWrap, cuerpo);
    fragmento.appendChild(tarjeta);
  });
  contenedorNoticias.replaceChildren(fragmento);
}

function mostrarEsqueletos() {
  const fragmento = document.createDocumentFragment();
  for (let i = 0; i < 6; i++) {
    const sk = document.createElement("div");
    sk.className = "tarjeta-esqueleto";
    sk.innerHTML = `<div class="esqueleto esq-img"></div>
      <div class="esqueleto esq-linea esq-corta"></div>
      <div class="esqueleto esq-linea esq-titulo"></div>
      <div class="esqueleto esq-linea"></div>`;
    fragmento.appendChild(sk);
  }
  contenedorNoticias.replaceChildren(fragmento);
}

function mostrarMensaje(titulo, detalle, tipo, textoAccion, accion) {
  panelMensaje.className = tipo === "info"
    ? "panel-mensaje info" : "panel-mensaje";
  const h2 = document.createElement("h2");
  h2.textContent = titulo;
  const p = document.createElement("p");
  p.textContent = detalle;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-secundario";
  btn.textContent = textoAccion;
  btn.addEventListener("click", accion);
  panelMensaje.replaceChildren(h2, p, btn);
}

function ocultarMensaje() {
  panelMensaje.className = "panel-mensaje oculto";
  panelMensaje.replaceChildren();
}

function abrirModal(art) {
  modalImagen.src = art.imagen;
  modalImagen.alt = `Portada de ${art.titulo}`;
  modalImagen.onerror = () => { modalImagen.src = IMAGEN_RESPALDO; };
  const partes = [art.fuente, formatearFecha(art.fecha)];
  if (art.autor) partes.push(art.autor);
  modalMeta.textContent = partes.join(" · ");
  modalTitulo.textContent = art.titulo;
  modalResumen.textContent = art.contenido || art.resumen;
  if (art.url) {
    modalEnlace.href = art.url;
    modalEnlace.classList.remove("oculto");
  } else {
    modalEnlace.classList.add("oculto");
  }
  modal.showModal();
}

function actualizarEstadoCategorias() {
  const esGNews = estado.fuente === "gnews";
  chipsCategoria.forEach((chip) => { chip.disabled = !esGNews; });
}

// Registro de eventos de la interfaz
selectorFuente.value = estado.fuente;
actualizarEstadoCategorias();

selectorFuente.addEventListener("change", () => {
  estado.fuente = selectorFuente.value;
  actualizarEstadoCategorias();
  cargarNoticias();
});

btnActualizar.addEventListener("click", () => cargarNoticias());

chipsCategoria.forEach((chip) => {
  chip.addEventListener("click", () => {
    chipsCategoria.forEach((c) => {
      c.classList.remove("activa");
      c.setAttribute("aria-pressed", "false");
    });
    chip.classList.add("activa");
    chip.setAttribute("aria-pressed", "true");
    estado.categoria = chip.dataset.categoria;
    estado.busqueda = "";
    inputBuscar.value = "";
    cargarNoticias();
  });
});

formBuscar.addEventListener("submit", (e) => {
  e.preventDefault();
  estado.busqueda = inputBuscar.value.trim();
  cargarNoticias();
});

btnCerrarModal.addEventListener("click", () => modal.close());
btnVolverModal.addEventListener("click", () => modal.close());
modal.addEventListener("click", (e) => {
  if (e.target === modal) modal.close();
});

document.addEventListener("DOMContentLoaded", () => cargarNoticias());
