'use strict';
// v2
const PAGE_SIZE  = 60;
const WA_NUMBER  = '5493416068888';
const MAIL_TO    = 'revistarespiraok@gmail.com';
// El catálogo del Excel trae el precio de la publicación de ML. El sitio
// muestra su propio precio: ese valor por este factor, redondeado (ver
// precioSitio). Un solo número acá cambia el precio en todo el sitio.
// OJO: tiene que coincidir con FACTOR_PRECIO de generar-fichas.ps1.
const FACTOR_PRECIO = 0.88;

let allRecords = [];
let filtered   = [];
let displayed  = 0;
// Filtro por artista, activado desde la dirección (?artista=...). No tiene
// desplegable propio: se muestra como un cartel arriba de la grilla.
let artistaFiltro = '';
// Estilos (subgéneros) marcados dentro del género elegido. Son del género: al
// cambiarlo se vacían solos (ver applyFilters).
const estilosSel  = new Set();
let generoDeSel   = '';
let estilosConDiscos = new Set();

const PLACEHOLDER = `<svg viewBox="0 0 64 64" fill="none">
  <circle cx="32" cy="32" r="28" stroke="#ddd" stroke-width="2"/>
  <circle cx="32" cy="32" r="4" fill="#ddd"/>
</svg>`;

const WA_ICON = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg>`;

// ── DOM ───────────────────────────────────────────────────────────────────────
const grid         = document.getElementById('grid');
const searchInput  = document.getElementById('search');
const filterGenre  = document.getElementById('filter-genre');
const filterOrigin = document.getElementById('filter-origin');
const filterDecade = document.getElementById('filter-decade');
const filterTipo   = document.getElementById('filter-tipo');
const filterSort   = document.getElementById('filter-sort');
const btnReset     = document.getElementById('btn-reset');
const btnLoadMore  = document.getElementById('load-more');
const countEl      = document.getElementById('count');
const emptyEl      = document.getElementById('empty');
const loadingEl    = document.getElementById('loading');
const overlay      = document.getElementById('modal-overlay');
const modalClose   = document.getElementById('modal-close');

// ── Init ──────────────────────────────────────────────────────────────────────
async function init() {
  try {
    loadingEl.style.display = 'flex';
    // 'no-cache' revalida con el servidor (ETag): si el catálogo no cambió,
    // responde 304 y el navegador usa su copia local en vez de bajar todo de nuevo.
    const archivosPortada = Promise.all([leerSiEsta('data/portada.json'), leerSiEsta('data/portada-turnos.json')]);
    const res = await fetch('data/records.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.statusText);
    const raw = await res.json();
    [bloquesPortada, turnosPortada] = await archivosPortada;
    allRecords = raw.map(normalize);
    computeNewSet();
    populateSelects();
    // Leer parámetros de URL ?genero=...&orden=...
    const urlParams = new URLSearchParams(window.location.search);
    // Géneros renombrados o unificados (dic. 2026): cada grupo es "el mismo
    // género" con sus nombres viejos y el actual. Si el ?genero= de un link
    // (Google, compartido, una landing) no existe en el catálogo, se usa el
    // nombre de su grupo que sí exista. Sirve antes y después de actualizar.
    const GENEROS_EQUIVALENTES = [
      ['Disco y Electrónica', 'Electrónica'],
      ['Cine y TV', 'Banda de Sonido', 'Banda de Sonido de TV'],
      ['Humor - Recitados - Deportes', 'Humor y Recitados', 'Humor', 'Recitado', 'Deportes'],
      ['Folklore', 'Folclore'],
      ['Rock - Pop', 'Rock']
    ];
    const generoParam = urlParams.get('genero');
    const ordenParam  = urlParams.get('orden');
    if (generoParam) {
      const opciones = [...filterGenre.options];
      const buscar = g => opciones.find(o => o.value.toLowerCase() === g.trim().toLowerCase());
      let match = buscar(generoParam);
      if (!match) {
        const grupo = GENEROS_EQUIVALENTES.find(gr => gr.some(g => g.toLowerCase() === generoParam.trim().toLowerCase()));
        if (grupo) match = grupo.map(buscar).find(Boolean);
      }
      if (match) filterGenre.value = match.value;
    }
    // ?origen=Brasil — lo escribe syncUrl cuando se filtra por origen
    const origenParam = urlParams.get('origen');
    if (origenParam) {
      const matchOri = [...filterOrigin.options].find(o => o.value.toLowerCase() === origenParam.toLowerCase());
      if (matchOri) filterOrigin.value = matchOri.value;
    }
    if (ordenParam) {
      const matchSort = [...filterSort.options].find(o => o.value === ordenParam);
      if (matchSort) filterSort.value = matchSort.value;
    }
    // ?decada=1970 — lo usan las páginas de década para abrir el catálogo filtrado
    const decadaParam = urlParams.get('decada');
    if (decadaParam) {
      const matchDec = [...filterDecade.options].find(o => o.value === decadaParam);
      if (matchDec) filterDecade.value = matchDec.value;
    }
    // ?q=compilado — búsqueda desde otra página
    const qParam = urlParams.get('q');
    if (qParam) searchInput.value = qParam;
    // ?tipo=Compilados — lo usan las páginas de compilados y maxis
    const tipoParam = urlParams.get('tipo');
    if (tipoParam) {
      const matchTipo = [...filterTipo.options].find(o => o.value.toLowerCase() === tipoParam.toLowerCase());
      if (matchTipo) filterTipo.value = matchTipo.value;
    }
    // ?artista=varios-artistas — al hacer clic en el nombre del artista
    // cuando no tiene página propia. No usa ningún desplegable: filtra y
    // avisa arriba de la grilla con un cartelito para poder salir.
    artistaFiltro = urlParams.get('artista') || '';
    // ?estilo=Bossa Nova|MPB — lo marcado en el panel
    generoDeSel = filterGenre.value;
    if (generoDeSel) {
      const delGenero = allRecords.filter(r => r.genero === generoDeSel);
      (urlParams.get('estilo') || '').split('|').filter(Boolean).forEach(e => { if (delGenero.some(r => r.subgenero === e)) estilosSel.add(e); });
    }
    applyFilters();
    // Deep-link a un disco: ?id=1104560840 (o MLA1104560840) abre su modal
    const idParam = urlParams.get('id');
    if (idParam) {
      const idNum = idParam.replace(/\D/g, '');
      const rec = idNum && allRecords.find(r => r.mlid === idNum);
      if (rec) openModal(rec);
    }
  } catch (e) {
    loadingEl.style.display = 'none';
    grid.innerHTML = `<p style="padding:60px;color:#c00;grid-column:1/-1">
      Error al cargar: ${e.message}</p>`;
  }
}

// Saca acentos y pasa a minúsculas, para que el buscador no dependa de cómo
// se escriba: "leon" tiene que encontrar "León Gieco", "nino" a "Niño".
// Descompone cada letra acentuada en letra + tilde y borra las tildes.
function sinAcentos(s) {
  return (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

// Deja el texto listo para comparar en el buscador: sin acentos y sin signos.
// Apóstrofos y puntos se borran pegando las letras ("D'Arienzo" → "darienzo",
// "B.B. Muñoz" → "bb munoz"), porque la gente los omite al tipear. El resto
// de los signos (guiones, barras, &, comillas…) separan palabras: "Uh-Huh"
// se encuentra con "uh huh". Así también da igual si el celular escribe el
// apóstrofo recto (') o el curvo (’).
function paraBuscar(s) {
  return separarSignos(sinApostrofos(sinAcentos(s)));
}
function sinApostrofos(s)  { return s.replace(/['’‘`´.]/g, ''); }
function separarSignos(s)  { return s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }

// Palabras de la búsqueda, listas para comparar. Un texto que es solo signos
// ("%", "###") no deja palabras y equivale a no buscar nada.
// Los artículos y conectores no se exigen: "los beatles" tiene que encontrar
// lo mismo que "beatles", aunque el disco esté cargado como "The Beatles".
// Si la búsqueda es solo de esas palabras ("The The"), se buscan tal cual.
const PALABRAS_VACIAS = new Set(['el', 'la', 'los', 'las', 'the', 'de', 'del', 'y', 'and']);
function palabrasBusqueda(q) {
  const todas = paraBuscar(q).split(' ').filter(Boolean);
  const utiles = todas.filter(p => !PALABRAS_VACIAS.has(p));
  return utiles.length ? utiles : todas;
}

function normalize(r) {
  const lines = (r.desc || '').split('\n');
  let disco = '', tapa = '';
  for (const line of lines.slice(0, 5)) {
    const l = line.trim();
    if (/^disco\s*:/i.test(l)) disco = l.replace(/^disco\s*:\s*/i, '').trim();
    if (/^tapa\s*:/i.test(l))  tapa  = l.replace(/^tapa\s*:\s*/i, '').trim();
  }

  // Si el artista está vacío, lo extrae del título (formato: "Artista - Álbum - ...")
  let artista = r.artista;
  if (!artista && r.titulo) {
    const partes = r.titulo.split(' - ');
    if (partes.length >= 2) artista = partes[0].trim();
  }

  // Id numérico de la publicación de ML (para el deep-link ?id=...)
  const m = (r.url || '').match(/MLA-?(\d+)/);
  const mlid = m ? m[1] : '';

  return { ...r, artista, disco, tapa, mlid };
}

// Texto contra el que busca el catálogo, ya sin acentos ni signos. Se arma
// una sola vez por disco y queda guardado, para no repetir 4.000 conversiones
// por letra tipeada. Y se arma recién la primera vez que alguien busca: la
// mayoría de las visitas no usa el buscador y en un celular lento prepararlo
// al abrir la página demoraba la grilla.
// Además de las palabras sueltas, se agrega cada palabra original con los
// signos pegados ("AC/DC" → "acdc", "Uh-Huh" → "uhhuh"), para que también
// aparezca si alguien la escribe todo junto.
function textoBusqueda(r) {
  if (r.busq === undefined) {
    const base = sinApostrofos(sinAcentos(`${r.titulo || ''} ${r.artista || ''} ${r.album || ''}`));
    const pegadas = base.split(' ')
      .filter(w => /[^\p{L}\p{N}]/u.test(w))
      .map(w => w.replace(/[^\p{L}\p{N}]+/gu, ''))
      .filter(Boolean);
    r.busq = ` ${separarSignos(base)} ${pegadas.join(' ')} `;
  }
  return r.busq;
}

// Orden en que salen los géneros, elegido por Pablo. Para cambiarlo alcanza con
// mover los renglones. Un género nuevo que no esté acá sale al final.
const ORDEN_GENEROS = [
  'Rock - Pop',
  'ROCK ARGENTINO',
  'Cumbia y Cuarteto',
  'Melódico',
  'Disco y Electrónica',
  'Folklore',
  'Tango',
  'Jazz',
  'MPB',
  'Soul - Funk - R&B',
  'World Music',
  'Infantil',
  'Cine y tv',
  'Clásica',
  'Easy Listening',
  'Humor - Recitados - Deportes'
].map(g => g.toLowerCase());
const lugarGenero = g => (ORDEN_GENEROS.indexOf(g.toLowerCase()) + 1) || Infinity;

function populateSelects() {
  [...new Set(allRecords.map(r => r.genero).filter(Boolean))].sort()
    .sort((a, b) => lugarGenero(a) === lugarGenero(b) ? 0 : lugarGenero(a) - lugarGenero(b))
    .forEach(g => filterGenre.add(new Option(g, g)));
  [...new Set(allRecords.map(r => r.origen).filter(Boolean))].sort()
    .forEach(o => filterOrigin.add(new Option(o, o)));
  // Tipos de edición: se arman solos con lo que traiga el catálogo
  [...new Set(allRecords.flatMap(r => r.tipos || []))].sort()
    .forEach(t => filterTipo.add(new Option(t, t)));
}

// ── Filtros ───────────────────────────────────────────────────────────────────
// Buscar "Charly" con Clásica marcada no daba nada y confundía. Si la búsqueda
// y los filtros juntos dan 0 discos, manda lo último que se tocó:
//  - se escribió: se sacan el estilo y el género; si no alcanza, todos los filtros;
//  - se eligió un género: se borra la búsqueda.
// Si así tampoco hay nada, queda todo como estaba y sale el aviso de siempre.
let busquedaAnterior = '';
function destrabarBusqueda() {
  const q = searchInput.value.trim(), escribio = q !== busquedaAnterior;
  busquedaAnterior = q;
  const palabras = palabrasBusqueda(q);
  if (!palabras.length || artistaFiltro) return;
  const g = filterGenre.value, eligioGenero = g !== generoDeSel;
  const hay = (conTexto, conGenero, conEstilo, conResto) => allRecords.some(r =>
    (!conGenero || !g || r.genero === g)
    && (!conEstilo || eligioGenero || !estilosSel.size || estilosSel.has(r.subgenero))
    && (!conResto || cumpleResto(r))
    && (!conTexto || palabras.every(p => textoBusqueda(r).includes(p))));
  if (hay(true, true, true, true)) return;
  if (eligioGenero && g) {
    if (hay(false, true, true, true)) { searchInput.value = ''; busquedaAnterior = ''; }
  } else if (escribio) {
    if (hay(true, true, false, true)) estilosSel.clear();
    else if (hay(true, false, false, true)) filterGenre.value = '';
    else if (hay(true, false, false, false)) filterGenre.value = filterOrigin.value = filterDecade.value = filterTipo.value = '';
  }
}
function cumpleResto(r) {
  const y = parseInt(r.anio, 10), d = parseInt(filterDecade.value, 10);
  return (!filterOrigin.value || r.origen === filterOrigin.value)
    && (!filterTipo.value || (r.tipos || []).includes(filterTipo.value))
    && (!filterDecade.value || (y >= d && y < d + 10));
}

function applyFilters() {
  // Se busca palabra por palabra y no la frase entera, para que el orden no
  // importe: "gieco leon" encuentra lo mismo que "leon gieco". Pasa sobre todo
  // cuando alguien pega un texto copiado de otro lado.
  safe(destrabarBusqueda);
  const qPalabras = palabrasBusqueda(searchInput.value);
  const genre  = filterGenre.value;
  const origin = filterOrigin.value;
  const decade = filterDecade.value ? parseInt(filterDecade.value, 10) : null;
  const tipo   = filterTipo.value;

  const sort = filterSort.value;

  if (genre !== generoDeSel) { estilosSel.clear(); generoDeSel = genre; }

  const base = allRecords.filter(r => {
    if (qPalabras.length && !qPalabras.every(p => textoBusqueda(r).includes(p))) return false;
    if (genre  && r.genero !== genre)  return false;
    if (origin && r.origen !== origin) return false;
    if (tipo && !(r.tipos || []).includes(tipo)) return false;
    if (artistaFiltro && r.artistaSlug !== artistaFiltro) return false;
    if (decade !== null) {
      const y = parseInt(r.anio, 10);
      if (isNaN(y) || y < decade || y >= decade + 10) return false;
    }
    return true;
  });
  filtered = estilosSel.size ? base.filter(r => estilosSel.has(r.subgenero)) : base;
  // Lo que daría 0 discos se ve gris y no se puede marcar (ver pintarEstilos).
  estilosConDiscos = new Set(base.map(r => r.subgenero));

  if (sort === 'asc')    filtered.sort((a, b) => (a.precio || 0) - (b.precio || 0));
  if (sort === 'desc')   filtered.sort((a, b) => (b.precio || 0) - (a.precio || 0));
  if (sort === 'visits') filtered.sort((a, b) => (b.visitas || 0) - (a.visitas || 0));
  if (sort === 'new' || sort === '') filtered.sort((a, b) => {
    // Compara como strings ISO (yyyy-MM-ddTHH:mm:ss) — orden lexicográfico = cronológico
    if (!a.fecha && !b.fecha) return 0;
    if (!a.fecha) return 1;
    if (!b.fecha) return -1;
    return b.fecha.localeCompare(a.fecha);
  });

  displayed = 0;
  grid.innerHTML = '';
  emptyEl.style.display = 'none';
  countEl.textContent = filtered.length === 1
    ? '1 disco'
    : `${filtered.length.toLocaleString('es-AR')} discos`;
  pintarAvisoArtista();
  safe(pintarPortada);
  safe(pintarEstilos);
  safe(pintarCelular);
  safe(syncUrl);
  renderBatch();
}

// Refleja la búsqueda y los filtros en la dirección (?q=...&genero=...), así
// lo que se comparte desde el navegador es lo que se está viendo. Usa
// replaceState: los filtros no agregan pasos al historial. Solo toca sus propios parámetros (deja ?id= y cualquier otro).
function syncUrl() {
  const u = new URL(window.location);
  const poner = (clave, valor) => {
    if (valor) u.searchParams.set(clave, valor);
    else       u.searchParams.delete(clave);
  };
  poner('q',       searchInput.value.trim());
  poner('genero',  filterGenre.value);
  poner('estilo',   [...estilosSel].join('|'));
  poner('origen',  filterOrigin.value);
  poner('decada',  filterDecade.value);
  poner('tipo',    filterTipo.value);
  poner('artista', artistaFiltro);
  // "Más recientes" es el orden por defecto: no hace falta escribirlo
  poner('orden',   filterSort.value === 'new' ? '' : filterSort.value);
  if (u.href !== window.location.href) history.replaceState(history.state, '', u);
}

// ── Portada por bloques ───────────────────────────────────────────────────────
// Los bloques los arma Pablo con "ARMAR LA PORTADA.bat" (data/portada.json): se
// guarda la regla, no los discos. Se ven solo al entrar, sin filtros ni
// búsqueda, y abajo sigue la lista de siempre. Si el archivo falta o está roto,
// la portada es solo la lista.
const DISCOS_POR_BLOQUE = 8;
const cajaBloques = document.getElementById('bloques');
let bloquesPortada = null, turnosPortada = null, bloquesListos = false;

async function leerSiEsta(url) {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    return res.ok ? await res.json() : null;
  } catch { return null; }
}

// El día de hoy en Argentina, para que todos vean cambiar la portada a la vez.
const hoyArgentina = () => new Date(Date.now() - 3 * 36e5).toISOString().slice(0, 10);

function discosDelBloque(b) {
  const desde = b.decada ? parseInt(b.decada, 10) : null;
  return allRecords.filter(r => {
    if (b.genero && r.genero !== b.genero) return false;
    if (b.origen && r.origen !== b.origen) return false;
    if (b.tipo && !(r.tipos || []).includes(b.tipo)) return false;
    if (b.estilos?.length && !b.estilos.includes(r.subgenero)) return false;
    const y = parseInt(r.anio, 10);
    return desde === null || (y >= desde && y < desde + 10);
  });
}

const ORDEN_BLOQUE = {
  visitas: (a, b) => (b.visitas || 0) - (a.visitas || 0),
  nuevos:  (a, b) => (b.fecha || '').localeCompare(a.fecha || ''),
  barato:  (a, b) => (a.precio || 0) - (b.precio || 0),
  caro:    (a, b) => (b.precio || 0) - (a.precio || 0)
};

// Rotación: cada lunes los 8 siguientes por visitas, sin repetir. El orden lo
// deja escrito el programa (ver portada.ps1); acá solo se cuentan los lunes.
function elegirDelBloque(b, discos) {
  const orden = [...discos].sort(ORDEN_BLOQUE[b.modo] || ORDEN_BLOQUE.visitas);
  const turno = b.modo === 'rota' && turnosPortada?.bloques?.[b.id];
  if (!turno) return orden.slice(0, DISCOS_POR_BLOQUE);
  const porId = new Map(discos.map(r => [r.mlid, r]));
  const rueda = [...turno.cola, ...turno.salieron].map(id => porId.get(id)).filter(Boolean);
  if (!rueda.length) return orden.slice(0, DISCOS_POR_BLOQUE);
  const semanas = Math.max(0, Math.floor((Date.parse(hoyArgentina()) - Date.parse(turnosPortada.lunes)) / 6048e5)) || 0;
  const desde = semanas * DISCOS_POR_BLOQUE % rueda.length;
  return [...rueda.slice(desde), ...rueda.slice(0, desde)].slice(0, DISCOS_POR_BLOQUE);
}

// "Ver los 313" abre la lista con los filtros del bloque.
function enlaceDelBloque(b, cuantos) {
  const conFiltros = b.genero || b.origen || b.decada || b.tipo;
  const orden = { barato: 'asc', caro: 'desc' }[b.modo] || (!conFiltros && b.modo !== 'nuevos' ? 'visits' : '');
  if (!conFiltros && !orden) return null;
  const p = new URLSearchParams();
  Object.entries({ genero: b.genero, estilo: (b.estilos || []).join('|'), origen: b.origen, decada: b.decada, tipo: b.tipo, orden })
    .forEach(([k, v]) => { if (v) p.set(k, v); });
  const a = document.createElement('a');
  a.href = '/?' + p;
  a.textContent = `Ver los ${cuantos.toLocaleString('es-AR')} →`;
  a.setAttribute('aria-label', `Ver los ${cuantos} discos de ${b.titulo}`);
  a.addEventListener('click', e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    filterGenre.value  = generoDeSel = b.genero || '';
    filterOrigin.value = b.origen || '';
    filterDecade.value = b.decada || '';
    filterTipo.value   = b.tipo || '';
    filterSort.value   = orden || 'new';
    estilosSel.clear();
    (b.estilos || []).forEach(x => estilosSel.add(x));
    applyFilters();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  return a;
}

function armarBloques() {
  const hoy = hoyArgentina(), partes = [];
  let puestos = 0;
  for (const b of bloquesPortada?.bloques || []) {
    if ((b.desde && hoy < b.desde) || (b.hasta && hoy > b.hasta)) continue;
    const discos = discosDelBloque(b);
    if (!discos.length) continue;
    const s = document.createElement('section');
    s.className = 'bloque';
    s.innerHTML = `<div class="bloque-cab"><h2>${esc(b.titulo)}</h2></div><div class="card-grid"></div>`;
    const ver = discos.length > DISCOS_POR_BLOQUE && enlaceDelBloque(b, discos.length);
    if (ver) s.firstChild.append(ver);
    s.lastChild.append(...elegirDelBloque(b, discos).map(r => createCard(r, puestos++)));
    partes.push(s);
  }
  if (!partes.length) return;
  const cab = document.createElement('div');
  cab.className = 'bloque-cab';
  cab.innerHTML = '<h2>Todos los discos</h2><span>Más recientes primero</span>';
  cajaBloques.replaceChildren(...partes, cab);
}

function pintarPortada() {
  if (!bloquesListos) { bloquesListos = true; safe(armarBloques); }
  const filtrando = searchInput.value.trim() || filterGenre.value || filterOrigin.value || filterDecade.value
    || filterTipo.value || artistaFiltro || filterSort.value !== 'new';
  cajaBloques.hidden = !!filtrando || !cajaBloques.children.length;
}

// ── Estilos dentro del género ─────────────────────────────────────────────────
// Los estilos salen del campo "subgenero" del catálogo (lo pone actualizar.ps1).
// Un género con menos de dos estilos no abre nada.
// En la compu, una columna al costado con todos los géneros; al tocar uno, sus
// estilos se abren ahí mismo. En el celular, dos tiras (ver pintarCelular).
const enCelular = window.matchMedia('(max-width: 760px)');
let estilosDibujados = null;  // género dibujado en la columna

const nombreGenero = g => g === 'ROCK ARGENTINO' ? 'Rock Argentino' : g;

// Estilos y cantidad de discos de un género. Se calcula una vez por género.
const datosGenero = {};
function datosDeGenero(g) {
  if (datosGenero[g]) return datosGenero[g];
  const estilos = new Map();
  let total = 0;
  for (const r of allRecords) {
    if (r.genero !== g) continue;
    total++;
    if (r.subgenero) estilos.set(r.subgenero, (estilos.get(r.subgenero) || 0) + 1);
  }
  return datosGenero[g] = {
    total,
    estilos: [...estilos].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
  };
}

const tieneEstilos = g => !!g && datosDeGenero(g).estilos.length > 1;

// La columna de la compu: todos los géneros, y debajo del elegido sus estilos.
function listaGeneros(g) {
  const div = document.createElement('div');
  div.innerHTML = '<p class="est-sec">Géneros</p>';
  const fila = (valor, texto, n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'est-fila';
    b.innerHTML = `<span>${esc(texto)}</span><span class="est-n">${n.toLocaleString('es-AR')}</span>`;
    b.setAttribute('aria-pressed', String(valor === g));
    b.dataset.genero = valor;
    b.addEventListener('click', () => {
      // Tocar el género abierto lo cierra y vuelve a todo el catálogo.
      filterGenre.value = valor === g ? '' : valor;
      applyFilters();
      const nueva = [...columnaEstilos.querySelectorAll('.est-fila')].find(f => f.dataset.genero === valor);
      if (nueva) nueva.focus({ preventScroll: true });
      if (grid.parentNode.getBoundingClientRect().top < 0) grid.parentNode.scrollIntoView();
    });
    div.appendChild(b);
  };
  fila('', 'Todos', allRecords.length);
  [...filterGenre.options].filter(o => o.value).forEach(o => {
    fila(o.value, nombreGenero(o.value), datosDeGenero(o.value).total);
    if (o.value === g && tieneEstilos(g)) {
      const l = listaEstilos(g);
      l.className = 'est-abierto';
      div.appendChild(l);
    }
  });
  return div;
}

function listaEstilos(g) {
  const d = datosDeGenero(g);
  const fila = (e, n) => `<label class="est-casilla">
    <input type="checkbox" value="${esc(e)}">
    <span class="est-cuadro"></span><span class="est-txt">${esc(e)}</span><span class="est-n">${n}</span></label>`;
  const div = document.createElement('div');
  div.innerHTML = `<p class="est-sec">Estilo</p>${d.estilos.map(([e, n]) => fila(e, n)).join('')}`;
  div.addEventListener('change', e => {
    if (e.target.checked) estilosSel.add(e.target.value); else estilosSel.delete(e.target.value);
    applyFilters();
  });
  return div;
}

// Se crean una sola vez, la primera que hacen falta.
let columnaEstilos, marcasEstilos;
const cartelColecciones = document.querySelector('.col-banner');
function crearEstilos() {
  columnaEstilos = document.createElement('aside');
  columnaEstilos.className = 'est-columna';
  columnaEstilos.setAttribute('aria-label', 'Géneros y estilos');
  marcasEstilos = document.createElement('div');
  marcasEstilos.className = 'est-marcas';
  grid.parentNode.prepend(columnaEstilos, marcasEstilos);
  enCelular.addEventListener('change', pintarEstilos);
}

function pintarEstilos() {
  const g = filterGenre.value, celu = enCelular.matches;
  if (!allRecords.some(r => r.subgenero)) return;
  if (!columnaEstilos) crearEstilos();

  grid.parentNode.classList.toggle('con-estilos', !celu);
  columnaEstilos.hidden = celu;
  // En la compu el cartel de colecciones va al lado de la columna, para que los
  // géneros se vean apenas se entra. En el celular va después de los discos.
  if (!celu && cartelColecciones.parentNode !== grid.parentNode) columnaEstilos.after(cartelColecciones);
  if (celu) { columnaEstilos.innerHTML = ''; estilosDibujados = null; }
  else if (estilosDibujados !== g) {
    columnaEstilos.replaceChildren(listaGeneros(g));
    // Si lo que se abrió no entra, la columna baja lo justo, sin esconder el
    // género elegido.
    const f = g && columnaEstilos.querySelector('[aria-pressed="true"]');
    const abierto = columnaEstilos.querySelector('.est-abierto') || f;
    columnaEstilos.scrollTop = f
      ? Math.min(f.offsetTop - 34, abierto.offsetTop + abierto.offsetHeight - columnaEstilos.clientHeight) : 0;
    estilosDibujados = g;
  }

  marcasEstilos.innerHTML = '';
  estilosSel.forEach(nombre => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'est-marca';
    b.textContent = `${nombre} ✕`;
    b.setAttribute('aria-label', `Quitar ${nombre}`);
    b.addEventListener('click', () => { estilosSel.delete(nombre); applyFilters(); });
    marcasEstilos.appendChild(b);
  });
  marcasEstilos.hidden = celu || !estilosSel.size;   // en el celular se ve en la tira

  document.querySelectorAll('.est-casilla input').forEach(i => {
    i.checked = estilosSel.has(i.value);
    i.disabled = !i.checked && !estilosConDiscos.has(i.value);
  });
}

// ── Celular: dos tiras y panel de filtros ─────────────────────────────────────
// Arriba, fijas, una tira con los géneros y, al tocar uno, otra con sus
// estilos. Todo pasa por los mismos desplegables que la compu: las tiras y el
// panel solo les cambian el valor.
const porId = id => document.getElementById(id);
const tiraGeneros  = porId('tira-generos');
const tiraEstilos  = porId('tira-estilos');
const panelFiltros = porId('panel-filtros');
const panelCuerpo  = porId('panel-cuerpo');
const abrirFiltros = porId('abrir-filtros');
const ordenBase    = filterSort.options[0].value;   // el orden con el que abre el sitio
let estilosEnTira = null;    // género dibujado en la segunda tira
let celularListo  = false;

const plural = n => n === 1 ? '1 disco' : `${n.toLocaleString('es-AR')} discos`;

function botonCelu(texto, valor, alTocar) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'celu-boton';
  b.textContent = texto;
  b.dataset.valor = valor;
  b.addEventListener('click', alTocar);
  return b;
}

// El último botón a la vista tiene que quedar cortado en el borde: así se nota
// que hay más. Si justo cae entero o casi no asoma, se cambia apenas el
// relleno de todos hasta que quede cortado.
function cortarEnElBorde(tira) {
  for (const extra of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, 6]) {
    tira.style.setProperty('--extra', extra + 'px');
    if (tira.scrollWidth <= tira.clientWidth) return;
    const borde = tira.clientWidth;
    const cortado = [...tira.children].some(b => {
      const x = b.offsetLeft - tira.offsetLeft;
      return borde - x >= 28 && x + b.offsetWidth - borde >= 14;
    });
    if (cortado) return;
  }
  tira.style.removeProperty('--extra');
}

// Deja a la vista el botón elegido, centrado si estaba tapado o cortado.
function mostrarElegido(tira) {
  const b = tira.querySelector('[aria-pressed="true"]');
  if (!b || tira.hidden) return;
  const x = b.offsetLeft - tira.offsetLeft;
  if (x >= tira.scrollLeft + 8 && x + b.offsetWidth <= tira.scrollLeft + tira.clientWidth - 24) return;
  tira.scrollLeft = x - (tira.clientWidth - b.offsetWidth) / 2;
}

function acomodarTiras() {
  if (!enCelular.matches) return;
  [tiraGeneros, tiraEstilos].forEach(t => { if (!t.hidden) { cortarEnElBorde(t); mostrarElegido(t); } });
  // Lo fijo de arriba cambia de alto según haya una o dos tiras.
  document.documentElement.style.setProperty('--alto-fijo', tiraGeneros.parentNode.offsetHeight + 'px');
}

// El cartel de colecciones, en el celular, va después de los discos.
function ubicarCartel() {
  if (enCelular.matches) grid.parentNode.after(cartelColecciones);
  else if (cartelColecciones.previousElementSibling === grid.parentNode) grid.parentNode.before(cartelColecciones);
}

// Origen y Limpiar son los mismos de la compu: se mudan al panel y vuelven.
function ubicarFiltros() {
  const origen = filterOrigin.parentNode, celu = enCelular.matches;
  if (celu && origen.parentNode !== panelCuerpo) {
    panelCuerpo.append(origen);
    porId('panel-pie').prepend(btnReset);
  }
  if (!celu && origen.parentNode === panelCuerpo) {
    filterDecade.parentNode.before(origen);
    countEl.before(btnReset);
  }
}

function crearCelular() {
  const elegirGenero = g => { filterGenre.value = g; applyFilters(); };
  tiraGeneros.append(botonCelu('Todos', '', () => elegirGenero('')),
    ...[...filterGenre.options].filter(o => o.value).map(o => botonCelu(nombreGenero(o.value), o.value, () => elegirGenero(o.value))));

  [[filterSort, 'Ordenar por', t => t.replace(' primero', '')],
   [filterDecade, 'Década', t => t.replace(/^19(\d0)s$/, '$1').replace(/^Todas.*/, 'Todas')],
   [filterTipo, 'Tipo de edición', t => t.replace(/^Todos.*/, 'Todos')]].forEach(([select, titulo, corto]) => {
    const grupo = document.createElement('div');
    grupo.className = 'celu-grupo';
    grupo.setAttribute('role', 'group');
    grupo.setAttribute('aria-label', titulo);
    grupo.dataset.de = select.id;
    grupo.innerHTML = `<h3>${titulo}</h3><div></div>`;
    grupo.lastChild.append(...[...select.options].map(o =>
      botonCelu(corto(o.text), o.value, () => { select.value = o.value; applyFilters(); })));
    panelCuerpo.append(grupo);
  });
  const h = document.createElement('h3');
  h.textContent = 'Origen';
  panelCuerpo.append(h);
  document.fonts?.ready.then(acomodarTiras);
}

function pintarCelular() {
  const primera = !celularListo;
  if (primera) { crearCelular(); celularListo = true; }
  ubicarCartel();
  ubicarFiltros();
  if (!enCelular.matches) { cerrarPanel(); return; }

  const g = filterGenre.value;
  tiraGeneros.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.valor === g)));

  if (estilosEnTira !== g) {
    estilosEnTira = g;
    const elegir = e => { estilosSel.clear(); if (e) estilosSel.add(e); applyFilters(); };
    tiraEstilos.replaceChildren();
    tiraEstilos.hidden = !tieneEstilos(g);
    if (!tiraEstilos.hidden) tiraEstilos.append(botonCelu('Todo', '', () => elegir('')),
      ...datosDeGenero(g).estilos.map(([e]) => botonCelu(e, e, () => elegir(e))));
    tiraEstilos.scrollLeft = 0;
  }
  tiraEstilos.querySelectorAll('button').forEach(b => {
    const e = b.dataset.valor, elegido = e ? estilosSel.has(e) : !estilosSel.size;
    b.setAttribute('aria-pressed', String(elegido));
    b.disabled = !!e && !elegido && !estilosConDiscos.has(e);
  });
  acomodarTiras();

  porId('celu-nombre').textContent =
    estilosSel.size === 1 ? [...estilosSel][0]
    : g ? nombreGenero(g)
    : filtered.length < allRecords.length ? 'Discos encontrados'
    : !cajaBloques.hidden ? 'Discos de vinilo'
    : filterSort.value === 'new' ? 'Últimos ingresos' : 'Todos los discos';
  porId('celu-cantidad').textContent = plural(filtered.length);

  panelCuerpo.querySelectorAll('.celu-grupo').forEach(grupo => {
    const valor = porId(grupo.dataset.de).value;
    grupo.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.valor === valor)));
  });
  const puestos = [filterOrigin.value, filterDecade.value, filterTipo.value, filterSort.value !== ordenBase].filter(Boolean).length;
  abrirFiltros.lastElementChild.textContent = puestos ? `Filtros (${puestos})` : 'Filtros';
  porId('panel-ver').textContent = filtered.length ? `Ver ${plural(filtered.length)}` : 'No hay discos con esos filtros';

  if (!primera) window.scrollTo({ top: 0, behavior: 'instant' });
}

// El panel suma un paso al historial, como la ventana del disco: así el botón
// "Atrás" del teléfono lo cierra en vez de salir del sitio.
abrirFiltros.addEventListener('click', () => {
  panelFiltros.hidden = false;
  document.body.style.overflow = 'hidden';
  [...document.body.children].forEach(el => { if (el !== panelFiltros && el.tagName !== 'SCRIPT') el.inert = true; });
  history.pushState({ filtros: true }, '', window.location.href);
  porId('panel-cerrar').focus({ preventScroll: true });
});
function cerrarPanel() {
  if (panelFiltros.hidden) return;
  panelFiltros.hidden = true;
  document.body.style.overflow = '';
  [...document.body.children].forEach(el => { el.inert = false; });
  abrirFiltros.focus({ preventScroll: true });
}
function volverDelPanel() {
  if (history.state?.filtros) history.back(); else cerrarPanel();
}
porId('panel-cerrar').addEventListener('click', volverDelPanel);
porId('panel-ver').addEventListener('click', volverDelPanel);
window.addEventListener('popstate', () => {
  if (panelFiltros.hidden) return;
  cerrarPanel();
  // El paso de abajo tiene la dirección de antes de tocar los filtros.
  safe(syncUrl);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panelFiltros.hidden) volverDelPanel(); });
enCelular.addEventListener('change', () => { if (celularListo) pintarCelular(); });
window.addEventListener('resize', () => { if (celularListo) acomodarTiras(); });
ubicarCartel();

// Cuando se entra por ?artista=..., avisa qué se está viendo y da la salida.
// Sin esto el visitante ve un catálogo recortado sin saber por qué.
function pintarAvisoArtista() {
  const previo = document.getElementById('aviso-artista');
  if (previo) previo.remove();
  if (!artistaFiltro) return;

  const nombre = filtered.length ? filtered[0].artista : artistaFiltro.replace(/-/g, ' ');
  const div = document.createElement('div');
  div.id = 'aviso-artista';
  div.className = 'aviso-artista';
  div.innerHTML = `<span>Mostrando <strong>${esc(nombre)}</strong></span>
    <button type="button" id="quitar-artista">Ver todo el catálogo ✕</button>`;
  grid.parentNode.insertBefore(div, grid);

  document.getElementById('quitar-artista').addEventListener('click', () => {
    artistaFiltro = '';
    const u = new URL(window.location);
    u.searchParams.delete('artista');
    history.replaceState(history.state, '', u);
    applyFilters();
  });
}

// Si los filtros cambian dos veces antes de que se dibuje la grilla (dos
// cambios seguidos de orden, por ejemplo), se descarta el dibujo pendiente:
// si no, se pintaban los dos lotes y aparecían 120 discos en vez de 60.
let lotePendiente = 0;

function renderBatch() {
  loadingEl.style.display = 'flex';
  cancelAnimationFrame(lotePendiente);
  lotePendiente = requestAnimationFrame(() => {
    const batch = filtered.slice(displayed, displayed + PAGE_SIZE);

    if (batch.length === 0 && displayed === 0) {
      safe(pintarSinResultados);
      emptyEl.style.display = 'block';
      loadingEl.style.display = 'none';
      btnLoadMore.style.display = 'none';
      return;
    }

    const frag = document.createDocumentFragment();
    batch.forEach((r, i) => frag.appendChild(createCard(r, displayed + i + (cajaBloques.hidden ? 0 : TAPAS_INMEDIATAS))));
    grid.appendChild(frag);
    displayed += batch.length;

    loadingEl.style.display = 'none';
    // '' y no 'block': un botón en bloque ignora el text-align del contenedor
    // y quedaba pegado a la izquierda en vez de centrado.
    btnLoadMore.style.display = displayed < filtered.length ? '' : 'none';
  });
}

// Sin resultados no es un callejón: quien busca algo que no está es un pedido
// posible. Se ofrece preguntar por WhatsApp con lo buscado ya escrito.
function pintarSinResultados() {
  const q = searchInput.value.trim();
  const texto = q
    ? `Hola! Busco "${q}" en vinilo y no lo encontré en el sitio. ¿Lo tienen o puede entrar?`
    : 'Hola! Estoy buscando un disco y no lo encontré en el sitio.';
  const href = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(texto)}`;
  emptyEl.innerHTML = `
    <p class="empty-titulo">${q ? `No encontramos “${esc(q)}” en el catálogo.` : 'No se encontraron discos con esos filtros.'}</p>
    <p class="empty-texto">Entran discos todas las semanas. Escribinos y te avisamos si lo tenemos o si entra.</p>
    <a class="empty-wa" href="${esc(href)}" target="_blank" rel="noopener">Preguntar por WhatsApp</a>
    <button type="button" class="empty-reset" id="empty-reset">Ver todo el catálogo</button>`;
  document.getElementById('empty-reset').addEventListener('click', () => btnReset.click());
}

// ── Badge "Nuevo" ─────────────────────────────────────────────────────────────
const NEW_BADGE_COUNT  = 80;   // máximo de badges a mostrar
const NEW_MAX_DAYS_MS  = 30 * 24 * 60 * 60 * 1000;

let newSet = new Set();

function computeNewSet() {
  newSet.clear();
  // Ordenar los que tienen fecha, de más nuevo a más viejo
  const withDate = allRecords
    .filter(r => r.fecha)
    .sort((a, b) => b.fecha.localeCompare(a.fecha));

  if (!withDate.length) return;

  // Si el más reciente tiene más de 30 días → sin badges
  const mostRecent = new Date(withDate[0].fecha).getTime();
  if (Date.now() - mostRecent > NEW_MAX_DAYS_MS) return;

  // Los primeros NEW_BADGE_COUNT más recientes llevan badge
  withDate.slice(0, NEW_BADGE_COUNT).forEach(r => newSet.add(r));
}

function isNew(r) { return newSet.has(r); }

// Red de seguridad: si un elemento del modal cambia o desaparece en una
// actualización, que no se caiga toda la ventana por eso. Un detalle que
// falta es preferible a que el disco no abra.
function safe(fn) {
  try { fn(); } catch (e) { console.warn('Detalle del modal omitido:', e.message); }
}

// Precio que muestra el sitio. Es el único precio: no se compara con ningún
// otro canal ni se presenta como descuento sobre nada.
//
// Redondea al mil más cercano, y solo si cae justo en una decena redonda lo
// baja diez pesos para que quede en X9.990. Es el mismo criterio de los
// precios de ML: 45.000 y no 44.990, pero 39.990 y no 40.000, porque ahí el
// .990 sí esquiva una barrera. La fórmula anterior dejaba el .990 siempre y
// producía números sin lógica (30.990, 43.990, 47.990).
// OJO: tiene que dar igual que Get-PrecioSitio de generar-fichas.ps1, o el
// catálogo mostraría un precio y la ficha otro.
function precioSitio(r) {
  if (!r.precio) return 0;
  let m = Math.round(r.precio * FACTOR_PRECIO / 1000) * 1000;
  if (m < 1000) m = 1000;
  return m % 10000 === 0 ? m - 10 : m;
}

// ── Tapas chicas ──────────────────────────────────────────────────────────────
// Las fotos del catálogo son las grandes de Mercado Libre (hasta 1200 px y
// 100-300 KB cada una). Para las miniaturas se pide la versión de 500 px en
// WebP del mismo servidor (~20 KB), que conserva las proporciones. Solo cambia
// direcciones con el formato conocido; cualquier otra queda como está. Si la
// chica fallara, la tarjeta vuelve sola a la foto original (ver más abajo).
function tapaChica(url) {
  const m = /^(https:\/\/http2\.mlstatic\.com\/)D_(\d+-ML[A-Z]\d+_\d+)-F\.jpg$/.exec(url || '');
  return m ? `${m[1]}D_NQ_NP_${m[2]}-O.webp` : url;
}
// Los errores de carga de imágenes no "suben" por la página, así que se
// escuchan en la fase de captura.
document.addEventListener('error', e => {
  const img = e.target;
  if (img && img.tagName === 'IMG' && img.dataset.grande && img.src !== img.dataset.grande) {
    img.src = img.dataset.grande;
  }
}, true);

// ── Card ──────────────────────────────────────────────────────────────────────
// Cuántas tapas se piden de entrada: las que se ven sin bajar en una
// pantalla grande. El resto se baja recién cuando el visitante se acerca.
const TAPAS_INMEDIATAS = 10;

function createCard(r, posicion = 0) {
  const card = document.createElement('article');
  card.className = 'card';

  const imgSrc = r.imagenes?.[0];
  const badgeHTML = isNew(r) ? `<span class="badge-new">Nuevo</span>` : '';
  // Una <img> de verdad y no un fondo CSS: así el navegador puede esperar a
  // que la tapa esté por aparecer (loading="lazy") en vez de pedir las 60 de
  // golpe, y el texto alternativo dice qué disco es.
  const carga = posicion < TAPAS_INMEDIATAS ? 'eager' : 'lazy';
  const imgHTML = imgSrc
    ? `${badgeHTML}<img class="card-img-inner" src="${esc(tapaChica(imgSrc))}" data-grande="${esc(imgSrc)}" alt="${esc(`${r.artista || ''} - ${r.album || r.titulo || ''}`)}" loading="${carga}" decoding="async">`
    : `${badgeHTML}<div class="card-img-inner card-placeholder" role="img" aria-label="${esc(r.artista || '')} - sin foto">${PLACEHOLDER}</div>`;

  const price = precioSitio(r) ? `$ ${precioSitio(r).toLocaleString('es-AR')}` : '';

  // Links de WhatsApp y mail con mensaje preescrito incluyendo link ML
  const { waHref, mailHref } = buildContactLinks(r);

  // La ficha del disco es un link real: permite abrir en pestaña nueva y le
  // da a Google un camino hacia las fichas. El clic normal sigue abriendo el
  // modal de siempre (ver más abajo).
  // Sin href si el disco no tiene ficha: un <a> sin href no navega a ningún lado
  const fichaHref = r.ficha ? ` href="/disco/${esc(r.ficha)}"` : '';

  card.innerHTML = `
    <a class="card-img-wrap"${fichaHref}>
      ${imgHTML}
    </a>
    <div class="card-body">
      <a class="card-artist"${fichaHref}>${esc(r.artista || '—')}</a>
      <a class="card-album"${fichaHref}>${esc(r.album || r.titulo || '')}</a>
      <div class="card-row">
        <span class="card-price">${price}</span>
        <span class="card-year">${esc(r.anio || '')}</span>
      </div>
      <div class="card-buttons">
        <a class="btn-card-direct" href="${waHref}" target="_blank" rel="noopener"
           onclick="event.stopPropagation()">
          ${WA_ICON} Consultar por WhatsApp
        </a>
        <a class="btn-card-ml" href="${esc(r.url || '#')}" target="_blank" rel="noopener"
           onclick="event.stopPropagation()">
          Ver en Mercado Libre
        </a>
      </div>
    </div>`;

  // Clic normal → abre el modal de siempre.
  // Ctrl/Cmd+clic, clic del medio o "abrir en pestaña nueva" → deja que el
  // navegador siga el link a la ficha, como con cualquier enlace.
  const abrirModal = e => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    openModal(r);
  };
  card.querySelectorAll('.card-img-wrap, .card-artist, .card-album')
      .forEach(el => el.addEventListener('click', abrirModal));

  return card;
}

// ── Links de contacto ─────────────────────────────────────────────────────────
function buildContactLinks(r) {
  const precio  = precioSitio(r);
  const linkFicha = r.ficha ? `${window.location.origin}/disco/${r.ficha}` : '';

  const waText = [
    `Hola! Me interesa este disco:`,
    `*${r.artista} — ${r.album || r.titulo}*${r.anio ? ` (${r.anio})` : ''}`,
    precio ? `Precio: $ ${precio.toLocaleString('es-AR')}` : '',
    ``,
    linkFicha ? linkFicha : '',
    ``,
    `¿Está disponible?`,
  ].filter(l => l !== undefined).join('\n');

  const mailSubject = `Consulta: ${r.artista} — ${r.album || r.titulo}`;
  const mailBody = [
    `Hola,`,
    ``,
    `Me interesa el siguiente disco:`,
    `${r.artista} — ${r.album || r.titulo}${r.anio ? ` (${r.anio})` : ''}`,
    precio ? `Precio: $ ${precio.toLocaleString('es-AR')}` : '',
    ``,
    linkFicha ? linkFicha : '',
    ``,
    `¿Está disponible?`,
    ``,
    `Gracias!`,
  ].filter(l => l !== undefined).join('\n');

  return {
    waHref:   `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(waText)}`,
    mailHref: `mailto:${MAIL_TO}?subject=${encodeURIComponent(mailSubject)}&body=${encodeURIComponent(mailBody)}`,
  };
}

// ── Discos relacionados ───────────────────────────────────────────────────────
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getRelated(r, count = 4) {
  const artist = (r.artista || '').toLowerCase().trim();
  const genre  = (r.genero  || '').trim();
  // "Varios Artistas" no es un artista: juntaría compilados de cualquier género.
  const varios = /^(varios|various|artistas varios)\b/.test(artist);

  // Nivel 1: otros discos del mismo artista (hasta 2 lugares)
  const byArtist = artist && !varios
    ? shuffle(allRecords.filter(x => x !== r && (x.artista || '').toLowerCase().trim() === artist))
    : [];

  // Nivel 2: mismo subgénero. Nivel 3: mismo género, solo si no alcanzan.
  const used = new Set(byArtist.slice(0, 2));
  used.add(r);
  const delGenero = genre
    ? shuffle(allRecords.filter(x => !used.has(x) && (x.genero || '').trim() === genre))
    : [];
  const cerca   = x => !!r.subgenero && x.subgenero === r.subgenero;
  const byGenre = [...delGenero.filter(cerca), ...delGenero.filter(x => !cerca(x))];

  const result = [
    ...byArtist.slice(0, 2),
    ...byGenre.slice(0, count - Math.min(2, byArtist.length)),
  ];

  return result.slice(0, count);
}

// ── Modal ─────────────────────────────────────────────────────────────────────
let currentRecord = null;

// Refleja el disco abierto en la URL (?id=...).
// Al ABRIR la ventana se agrega un paso al historial, para que el botón
// "Atrás" del celular cierre la ventana en vez de sacar a la persona del
// sitio. Al pasar de un disco a otro relacionado se reemplaza ese mismo paso
// (no se acumulan diez "Atrás"). El paso lleva la marca {disco:true} para
// saber, al cerrar, si hay que volver uno atrás o solo limpiar la dirección.
function urlConId(mlid) {
  const u = new URL(window.location);
  if (mlid) u.searchParams.set('id', mlid);
  else      u.searchParams.delete('id');
  return u;
}
function pasoDeDisco() { return !!(history.state && history.state.disco); }

// desdeHistorial: la ventana se abre porque el navegador volvió/avanzó a un
// paso que ya tiene el ?id= puesto; no hay que tocar el historial.
function openModal(r, desdeHistorial = false) {
  currentRecord = r;
  safe(() => {
    if (desdeHistorial) return;
    if (pasoDeDisco()) {
      history.replaceState({ disco: true }, '', urlConId(r.mlid));
    } else {
      // Deja abajo la dirección del catálogo sin ?id= (importa cuando se
      // entra por un link directo a un disco: "Atrás" cierra la ventana y
      // queda el catálogo) y arriba el paso del disco.
      history.replaceState(history.state, '', urlConId(null));
      history.pushState({ disco: true }, '', urlConId(r.mlid));
    }
  });
  safe(() => { shareBtn.style.display = r.mlid ? '' : 'none'; });
  safe(() => { document.querySelector('.modal').scrollTop = 0; });
  const gallery = document.getElementById('modal-gallery');
  if (r.imagenes?.length) {
    gallery.innerHTML = r.imagenes
      .map(s => `<img src="${esc(s)}" alt="${esc(r.titulo || '')}" loading="lazy">`)
      .join('');
  } else {
    gallery.innerHTML = `<div class="modal-gallery-placeholder">${PLACEHOLDER}</div>`;
  }

  // El nombre del artista lleva a su página cuando existe
  const artEl = document.getElementById('modal-artist');
  if (r.artistaUrl) {
    // Además del nombre, un aviso explícito de que hay más discos suyos: no
    // todo el mundo sabe que el nombre se puede tocar. artistaUrl viene vacío
    // cuando el artista tiene un solo disco.
    artEl.innerHTML = `<a href="${esc(r.artistaUrl)}">${esc(r.artista || '')}</a>
      <a class="modal-mas-artista" href="${esc(r.artistaUrl)}">Ver más discos →</a>`;
  } else {
    artEl.textContent = r.artista || '';
  }
  document.getElementById('modal-title').textContent  = r.titulo  || '';

  const tags = [
    r.genero,
    r.origen,
    r.compania,
    r.discos   ? `${r.discos} disco${r.discos > 1 ? 's' : ''}` : null,
    r.canciones ? `${r.canciones} canciones` : null,
    r.disco     ? `Disco: ${r.disco}` : null,
    r.tapa      ? `Tapa: ${r.tapa}`   : null,
  ].filter(Boolean);
  document.getElementById('modal-tags').innerHTML =
    tags.map(t => `<span>${esc(String(t))}</span>`).join('');

  const precio = precioSitio(r);
  document.getElementById('modal-price').textContent =
    precio ? `$ ${precio.toLocaleString('es-AR')}` : '';
  document.getElementById('modal-price-direct').textContent = '';

  const { waHref, mailHref } = buildContactLinks(r);
  document.getElementById('modal-btn-wa').href   = waHref;
  document.getElementById('modal-btn-mail').href = mailHref;
  document.getElementById('modal-btn-ml').href   = r.url || '#';


  // Condición Goldmine — extraer líneas tipo "Disco: VG+", "Tapa: NM", etc.
  const conditionEl = document.getElementById('modal-condition');
  const descEl      = document.getElementById('modal-desc');
  const condPattern = /^(disco|tapa|insert|vinilo|estado|funda)\s*:/i;
  const descLines   = (r.desc || '').split('\n');
  const condLines   = [];
  const restLines   = [];

  descLines.forEach(line => {
    const l = line.trim();
    if (condPattern.test(l)) {
      const colon = l.indexOf(':');
      condLines.push({ label: l.slice(0, colon).trim(), value: l.slice(colon + 1).trim() });
    } else {
      restLines.push(l);
    }
  });

  conditionEl.innerHTML = condLines.map(c => `
    <div class="condition-item">
      <span class="c-label">${esc(c.label)}</span>
      <span class="c-value">${esc(c.value)}</span>
    </div>`).join('');

  // Descripción sin las líneas de condición y sin líneas vacías iniciales
  const cleanDesc = restLines.join('\n').replace(/^\n+/, '').trim();
  descEl.textContent = cleanDesc;

  // Discos relacionados
  const relatedEl = document.getElementById('modal-related');
  const related = getRelated(r);
  if (related.length > 0) {
    relatedEl.style.display = 'block';
    relatedEl.innerHTML = `
      <p class="modal-related-title">Discos relacionados</p>
      <div class="related-grid">
        ${related.map((x, i) => {
          const src = x.imagenes?.[0];
          const imgStyle = src ? `style="background-image:url('${esc(tapaChica(src))}')"` : '';
          const imgClass = src ? 'related-card-img' : 'related-card-img card-placeholder';
          const price = precioSitio(x) ? `$ ${precioSitio(x).toLocaleString('es-AR')}` : '';
          // Un link de verdad (como las tarjetas de la grilla): se puede
          // alcanzar con Tab, abrir en otra pestaña y lo anuncia un lector
          // de pantalla. El clic normal abre el disco en esta misma ventana.
          const href = x.ficha ? ` href="/disco/${esc(x.ficha)}"` : ' href="#" role="button"';
          return `<a class="related-card" data-rel="${i}"${href}>
            <div class="${imgClass}" ${imgStyle}>${src ? '' : PLACEHOLDER}</div>
            <div class="related-card-info">
              <div class="related-card-artist">${esc(x.artista || '—')}</div>
              <div class="related-card-album">${esc(x.album || x.titulo || '')}</div>
              ${price ? `<div class="related-card-price">${price}</div>` : ''}
            </div>
          </a>`;
        }).join('')}
      </div>`;

    relatedEl.querySelectorAll('.related-card').forEach(el => {
      el.addEventListener('click', e => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        openModal(related[+el.dataset.rel]);
        safe(() => modalClose.focus({ preventScroll: true }));
      });
    });
  } else {
    relatedEl.style.display = 'none';
  }

  if (!overlay.classList.contains('open')) {
    overlay.classList.add('open');
    document.body.style.overflow = 'hidden';
    safe(bloquearFondo);
  }
}

// Mientras la ventana del disco está abierta, el resto de la página queda
// "inerte": Tab no se escapa hacia la grilla de atrás y el lector de pantalla
// lee solo la ventana. Al cerrar, el foco vuelve a la tarjeta desde donde se
// abrió, así quien navega con teclado no pierde el lugar.
let focoPrevio = null;

function bloquearFondo() {
  focoPrevio = document.activeElement;
  [...document.body.children].forEach(el => {
    if (el !== overlay && el.tagName !== 'SCRIPT') el.inert = true;
  });
  modalClose.focus({ preventScroll: true });
}

function liberarFondo() {
  [...document.body.children].forEach(el => { el.inert = false; });
  if (focoPrevio && document.contains(focoPrevio)) focoPrevio.focus({ preventScroll: true });
  focoPrevio = null;
}

// Cierra la ventana en pantalla, sin tocar el historial.
function ocultarModal() {
  if (!overlay.classList.contains('open')) return;
  overlay.classList.remove('open');
  document.body.style.overflow = '';
  currentRecord = null;
  safe(liberarFondo);
}

// Cierre pedido por la persona (✕, Escape, clic afuera): si la ventana sumó
// un paso al historial se vuelve ese paso, y el aviso del navegador
// (popstate) es el que la oculta. Si no, se oculta y se limpia la dirección.
function closeModal() {
  if (!overlay.classList.contains('open')) return;
  if (pasoDeDisco()) { history.back(); return; }
  ocultarModal();
  safe(() => history.replaceState(history.state, '', urlConId(null)));
}

// "Atrás" / "Adelante" del navegador: la ventana sigue a la dirección.
window.addEventListener('popstate', () => {
  const id = (new URL(window.location).searchParams.get('id') || '').replace(/\D/g, '');
  const rec = id && allRecords.find(r => r.mlid === id);
  if (rec) openModal(rec, true);
  else     ocultarModal();
});

// ── Compartir disco ───────────────────────────────────────────────────────────
const shareBtn = document.getElementById('modal-share');
const SHARE_LABEL = shareBtn.innerHTML;

shareBtn.addEventListener('click', async () => {
  if (!currentRecord?.mlid) return;
  // Apunta a la paginita de vista previa (/d/...), no directo a /?id=...,
  // porque WhatsApp/redes leen los og:tags del HTML crudo sin ejecutar JS.
  const url   = `${window.location.origin}/d/${currentRecord.mlid}.html`;
  const title = `${currentRecord.artista} — ${currentRecord.album || currentRecord.titulo}`;
  if (navigator.share) {
    try { await navigator.share({ title, url }); } catch { /* usuario canceló */ }
  } else {
    try {
      await navigator.clipboard.writeText(url);
      shareBtn.textContent = '✓ Link copiado';
      setTimeout(() => { shareBtn.innerHTML = SHARE_LABEL; }, 1600);
    } catch { window.prompt('Copiá el link:', url); }
  }
});

// ── Helpers ───────────────────────────────────────────────────────────────────
function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── Eventos ───────────────────────────────────────────────────────────────────
let searchTimer;
searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(applyFilters, 220);
});
// Enter busca sin esperar y, en el celular, baja el teclado para dejar ver
// los resultados (antes no hacía nada y el teclado tapaba media pantalla).
searchInput.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  clearTimeout(searchTimer);
  applyFilters();
  searchInput.blur();
});
filterGenre.addEventListener('change',  applyFilters);
filterOrigin.addEventListener('change', applyFilters);
filterDecade.addEventListener('change', applyFilters);
filterTipo.addEventListener('change',   applyFilters);
filterSort.addEventListener('change',   applyFilters);
btnReset.addEventListener('click', () => {
  searchInput.value = filterGenre.value = filterOrigin.value = filterDecade.value = filterTipo.value = '';
  artistaFiltro = '';
  const u = new URL(window.location);
  u.searchParams.delete('artista');
  history.replaceState(history.state, '', u);
  filterSort.value = 'new';
  applyFilters();
});
btnLoadMore.addEventListener('click', renderBatch);
modalClose.addEventListener('click', closeModal);
overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

init();
