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
// Estilos (subgéneros) y artistas marcados dentro del género elegido. Son del
// género: al cambiarlo se vacían solos (ver applyFilters).
const estilosSel  = new Set();
const artistasSel = new Set();   // artistaSlug
let generoDeSel   = '';
const hayConLoMarcado = { estilo: new Set(), artista: new Set() };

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
    const res = await fetch('data/records.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.statusText);
    const raw = await res.json();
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
    // ?estilo=Bossa Nova|MPB y ?artistas=slug|slug — lo marcado en el panel
    generoDeSel = filterGenre.value;
    if (generoDeSel) {
      const delGenero = allRecords.filter(r => r.genero === generoDeSel);
      const lista = p => (urlParams.get(p) || '').split('|').filter(Boolean);
      lista('estilo').forEach(e => { if (delGenero.some(r => r.subgenero === e)) estilosSel.add(e); });
      lista('artistas').forEach(s => { if (delGenero.some(r => r.artistaSlug === s)) artistasSel.add(s); });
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

function populateSelects() {
  [...new Set(allRecords.map(r => r.genero).filter(Boolean))].sort()
    .forEach(g => filterGenre.add(new Option(g, g)));
  [...new Set(allRecords.map(r => r.origen).filter(Boolean))].sort()
    .forEach(o => filterOrigin.add(new Option(o, o)));
  // Tipos de edición: se arman solos con lo que traiga el catálogo
  [...new Set(allRecords.flatMap(r => r.tipos || []))].sort()
    .forEach(t => filterTipo.add(new Option(t, t)));
}

// ── Filtros ───────────────────────────────────────────────────────────────────
function applyFilters() {
  // Se busca palabra por palabra y no la frase entera, para que el orden no
  // importe: "gieco leon" encuentra lo mismo que "leon gieco". Pasa sobre todo
  // cuando alguien pega un texto copiado de otro lado.
  const qPalabras = palabrasBusqueda(searchInput.value);
  const genre  = filterGenre.value;
  const origin = filterOrigin.value;
  const decade = filterDecade.value ? parseInt(filterDecade.value, 10) : null;
  const tipo   = filterTipo.value;

  const sort = filterSort.value;

  if (genre !== generoDeSel) { estilosSel.clear(); artistasSel.clear(); generoDeSel = genre; }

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
  const porEstilo  = r => !estilosSel.size  || estilosSel.has(r.subgenero);
  const porArtista = r => !artistasSel.size || artistasSel.has(r.artistaSlug);
  filtered = base.filter(r => porEstilo(r) && porArtista(r));
  // Lo que daría 0 discos se ve gris y no se puede marcar (ver pintarEstilos).
  hayConLoMarcado.estilo  = new Set(base.filter(porArtista).map(r => r.subgenero));
  hayConLoMarcado.artista = new Set(base.filter(porEstilo).map(r => r.artistaSlug));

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
  safe(pintarEstilos);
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
  poner('artistas', [...artistasSel].join('|'));
  poner('origen',  filterOrigin.value);
  poner('decada',  filterDecade.value);
  poner('tipo',    filterTipo.value);
  poner('artista', artistaFiltro);
  // "Más recientes" es el orden por defecto: no hace falta escribirlo
  poner('orden',   filterSort.value === 'new' ? '' : filterSort.value);
  if (u.href !== window.location.href) history.replaceState(history.state, '', u);
}

// ── Estilos dentro del género ─────────────────────────────────────────────────
// En la compu, una columna al costado con todos los géneros: al tocar uno, sus
// estilos se abren ahí mismo. En el celular, al elegir un género aparece un segundo botón que abre una hoja desde abajo. Los estilos salen del
// campo "subgenero" del catálogo (lo pone actualizar.ps1). Un género con menos
// de dos estilos no abre nada; un catálogo sin subgéneros se ve como siempre.
// Por género: [color, letra sobre ese color, color para escribir sobre blanco].
const COLORES_GENERO = {
  'rock - pop':          ['#E4572E', '#fff',    '#B93C16'],
  'rock argentino':      ['#D91F1A', '#fff',    '#C91A16'],
  'melodico':            ['#C87898', '#2B2420', '#96466A'],
  'easy listening':      ['#7FB7BE', '#2B2420', '#2F6D75'],
  'world music':         ['#C24D00', '#fff',    '#B34700'],
  'jazz':                ['#2E3A59', '#fff',    '#2E3A59'],
  'soul - funk - r&b':   ['#A85B18', '#fff',    '#9A5214'],
  'disco y electronica': ['#8E44AD', '#fff',    '#8E44AD'],
  'clasica':             ['#5B4B8A', '#fff',    '#5B4B8A'],
  'tango':               ['#6BA3CE', '#2B2420', '#2E6C9C'],
  'folklore':            ['#8B3218', '#fff',    '#8B3218'],
  'cumbia y cuarteto':   ['#F5C400', '#2B2420', '#7A6000'],
  'mpb':                 ['#17803B', '#fff',    '#157A38'],
  'cine y tv':           ['#34495E', '#fff',    '#34495E'],
  'infantil':            ['#F39C12', '#2B2420', '#8F5A00'],
  'humor - recitados - deportes': ['#0F7F69', '#fff', '#0E7561']
};
const COLOR_GENERO_COMUN = ['#444', '#fff', '#444'];
const enCelular = window.matchMedia('(max-width: 760px)');
let hojaEstilos = null;       // la hoja del celular, si está abierta
let estilosDibujados = null;  // género dibujado en la columna

const nombreGenero = g => g === 'ROCK ARGENTINO' ? 'Rock Argentino' : g;

// Estilos y artistas con más discos de un género. Se calcula una vez por género.
const datosGenero = {};
// El mismo artista puede estar escrito de varias formas ("BEE GEES", "Bee Gees"):
// se muestra la más usada y, si empatan, la que no va toda en mayúsculas.
const masUsado = nombres => Object.keys(nombres).sort((a, b) =>
  nombres[b] - nombres[a] || (a === a.toUpperCase()) - (b === b.toUpperCase()))[0];
function datosDeGenero(g) {
  if (datosGenero[g]) return datosGenero[g];
  const estilos = new Map(), artistas = new Map();
  let total = 0;
  for (const r of allRecords) {
    if (r.genero !== g) continue;
    total++;
    if (r.subgenero) estilos.set(r.subgenero, (estilos.get(r.subgenero) || 0) + 1);
    if (r.artistaSlug && !/^(varios|various|artistas-varios)/i.test(r.artistaSlug)) {
      const a = artistas.get(r.artistaSlug) || { nombres: {}, n: 0 };
      a.n++;
      a.nombres[r.artista] = (a.nombres[r.artista] || 0) + 1;
      artistas.set(r.artistaSlug, a);
    }
  }
  return datosGenero[g] = {
    total,
    estilos: [...estilos].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')),
    artistas: [...artistas].map(([slug, a]) => [slug, masUsado(a.nombres), a.n]).filter(a => a[2] > 1)
      .sort((a, b) => b[2] - a[2] || a[1].localeCompare(b[1], 'es')).slice(0, 5)
  };
}

const nombreArtista = (g, slug) => (datosDeGenero(g).artistas.find(a => a[0] === slug) ||
  [0, (allRecords.find(r => r.artistaSlug === slug) || {}).artista || slug])[1];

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

// En pantallas angostas los géneros van arriba, en una tira que se corre con el dedo.
function pintarTira(g) {
  if (!tiraGeneros.childElementCount) {
    const generos = [...filterGenre.options].map(o => o.value);
    generos.forEach(v => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'est-pastilla';
      b.dataset.genero = v;
      b.textContent = v ? nombreGenero(v) : 'Todos';
      b.addEventListener('click', () => { filterGenre.value = v; applyFilters(); });
      tiraGeneros.appendChild(b);
    });
  }
  for (const b of tiraGeneros.children) {
    const si = b.dataset.genero === g;
    b.setAttribute('aria-pressed', String(si));
    if (si) tiraGeneros.scrollLeft = b.offsetLeft - 60;
  }
}

function listaEstilos(g) {
  const d = datosDeGenero(g);
  const fila = (tipo, valor, texto, n) => `<label class="est-casilla">
    <input type="checkbox" data-tipo="${tipo}" value="${esc(valor)}">
    <span class="est-cuadro"></span><span class="est-txt">${esc(texto)}</span><span class="est-n">${n}</span></label>`;
  const div = document.createElement('div');
  div.innerHTML = `<p class="est-genero">${esc(nombreGenero(g))}</p>
    <p class="est-total">${d.total.toLocaleString('es-AR')} discos</p>
    <p class="est-sec">Estilo</p>${d.estilos.map(([e, n]) => fila('estilo', e, e, n)).join('')}
    ${d.artistas.length ? `<p class="est-sec">Artistas con más discos</p>${d.artistas.map(([s, a, n]) => fila('artista', s, a, n)).join('')}` : ''}`;
  div.addEventListener('change', e => {
    const set = e.target.dataset.tipo === 'estilo' ? estilosSel : artistasSel;
    if (e.target.checked) set.add(e.target.value); else set.delete(e.target.value);
    applyFilters();
  });
  return div;
}

// Se crean una sola vez, la primera que hacen falta.
let columnaEstilos, marcasEstilos, botonEstilos, tiraGeneros;
function crearEstilos() {
  const main = grid.parentNode;
  columnaEstilos = document.createElement('aside');
  columnaEstilos.className = 'est-columna';
  columnaEstilos.setAttribute('aria-label', 'Filtrar por estilo');
  marcasEstilos = document.createElement('div');
  marcasEstilos.className = 'est-marcas';
  // El cartel de colecciones pasa adentro, para que la columna arranque arriba
  // de todo y los géneros se vean apenas se entra.
  const cartel = document.querySelector('.col-banner');
  main.prepend(columnaEstilos, ...(cartel ? [cartel] : []), marcasEstilos);
  tiraGeneros = document.createElement('div');
  tiraGeneros.className = 'est-tira';
  tiraGeneros.setAttribute('aria-label', 'Géneros');
  document.querySelector('.filters-bar').prepend(tiraGeneros);
  const grupo = document.createElement('div');
  grupo.className = 'filter-group';
  botonEstilos = document.createElement('button');
  botonEstilos.type = 'button';
  botonEstilos.className = 'est-boton';
  botonEstilos.setAttribute('aria-haspopup', 'dialog');
  botonEstilos.addEventListener('click', abrirHojaEstilos);
  grupo.appendChild(botonEstilos);
  filterGenre.parentNode.after(grupo);
  enCelular.addEventListener('change', () => { cerrarHojaEstilos(); pintarEstilos(); });
}

function pintarEstilos() {
  const g = filterGenre.value, hay = tieneEstilos(g), celu = enCelular.matches;
  if (!allRecords.some(r => r.subgenero)) return;
  if (!columnaEstilos) crearEstilos();

  const [color, letra, texto] = COLORES_GENERO[sinAcentos(g)] || COLOR_GENERO_COMUN;
  const raiz = document.documentElement.style;
  raiz.setProperty('--est', color);
  raiz.setProperty('--est-letra', letra);
  raiz.setProperty('--est-texto', texto);

  grid.parentNode.classList.toggle('con-estilos', !celu);
  filterGenre.classList.toggle('est-elegido', hay && celu);
  columnaEstilos.hidden = celu;
  tiraGeneros.hidden = !celu;
  if (celu) pintarTira(g);
  botonEstilos.parentNode.hidden = !hay || !celu;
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
  if (hay) {
    const marca = (set, valor, nombre) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'est-marca';
      b.textContent = `${nombre} ✕`;
      b.setAttribute('aria-label', `Quitar ${nombre}`);
      b.addEventListener('click', () => { set.delete(valor); applyFilters(); });
      marcasEstilos.appendChild(b);
    };
    estilosSel.forEach(e => marca(estilosSel, e, e));
    artistasSel.forEach(s => marca(artistasSel, s, nombreArtista(g, s)));

    const n = estilosSel.size + artistasSel.size;
    botonEstilos.textContent = n
      ? `${n} elegido${n > 1 ? 's' : ''} ▾`
      : `${datosDeGenero(g).estilos.length} estilos ▾`;
    // La primera vez de la visita el botón late, para que se vea.
    if (celu) safe(() => {
      if (sessionStorage.getItem('estilos-visto')) return;
      sessionStorage.setItem('estilos-visto', '1');
      botonEstilos.classList.add('late');
    });
  }
  marcasEstilos.hidden = !marcasEstilos.childElementCount;

  document.querySelectorAll('.est-casilla input').forEach(i => {
    i.checked = (i.dataset.tipo === 'estilo' ? estilosSel : artistasSel).has(i.value);
    i.disabled = !i.checked && !hayConLoMarcado[i.dataset.tipo].has(i.value);
  });
  if (hojaEstilos) hojaEstilos.querySelector('.est-ver').textContent = textoVerDiscos();
}

const textoVerDiscos = () => filtered.length === 1 ? 'Ver 1 disco' : `Ver ${filtered.length.toLocaleString('es-AR')} discos`;

function abrirHojaEstilos() {
  cerrarHojaEstilos();
  hojaEstilos = document.createElement('div');
  hojaEstilos.className = 'est-fondo';
  hojaEstilos.innerHTML = `<div class="est-hoja" role="dialog" aria-modal="true" aria-label="Elegir estilos">
    <div class="est-hoja-cab"><b>Elegí uno o varios</b><button type="button" class="est-x" aria-label="Cerrar">✕</button></div>
    <div class="est-hoja-cuerpo"></div>
    <button type="button" class="est-ver"></button></div>`;
  hojaEstilos.querySelector('.est-hoja-cuerpo').appendChild(listaEstilos(filterGenre.value));
  hojaEstilos.addEventListener('click', e => { if (e.target === hojaEstilos) cerrarHojaEstilos(); });
  hojaEstilos.querySelector('.est-x').addEventListener('click', cerrarHojaEstilos);
  hojaEstilos.querySelector('.est-ver').addEventListener('click', cerrarHojaEstilos);
  document.body.appendChild(hojaEstilos);
  document.body.style.overflow = 'hidden';
  pintarEstilos();
  hojaEstilos.querySelector('.est-x').focus();
}
function cerrarHojaEstilos() {
  if (!hojaEstilos) return;
  hojaEstilos.remove();
  hojaEstilos = null;
  document.body.style.overflow = '';
  botonEstilos.focus();
}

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
    batch.forEach((r, i) => frag.appendChild(createCard(r, displayed + i)));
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

  // Nivel 1: otros discos del mismo artista (hasta 2 lugares)
  const byArtist = artist
    ? shuffle(allRecords.filter(x => x !== r && (x.artista || '').toLowerCase().trim() === artist))
    : [];

  // Nivel 2: mismo género — rellena los lugares que quedaron vacíos
  const used = new Set(byArtist.slice(0, 2));
  used.add(r);
  const byGenre = genre
    ? shuffle(allRecords.filter(x => !used.has(x) && (x.genero || '').trim() === genre))
    : [];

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
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (hojaEstilos) cerrarHojaEstilos(); else closeModal(); } });

init();
