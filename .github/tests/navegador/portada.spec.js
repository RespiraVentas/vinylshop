// Portada por bloques: data/portada.json (la regla) y data/portada-turnos.json
// (la rotación de los lunes).
'use strict';
const { test, expect, catalogo, esperarCatalogo, contador, anchoExcedido, elegir } = require('./ayuda');

const id = r => ((r.url || '').match(/MLA-?(\d+)/) || [])[1];
const deGenero = g => catalogo().filter(r => r.genero === g)
  .sort((a, b) => (b.visitas || 0) - (a.visitas || 0) || id(a) - id(b));
const bloque = (extra = {}) => ({ id: 'x1', titulo: 'Prueba', genero: 'Jazz', estilos: [], decada: '', origen: '', tipo: '', modo: 'rota', desde: '', hasta: '', ...extra });
const turno = (genero, lunes) => ({ lunes, bloques: { x1: { cola: deGenero(genero).map(id), salieron: [], vuelta: [] } } });

async function abrir(page, bloques, turnos, hoy = '2026-12-30T12:00:00-03:00') {
  await page.clock.setFixedTime(new Date(hoy));
  await page.route('**/data/portada.json', r => bloques ? r.fulfill({ json: { bloques } }) : r.fulfill({ status: 404, body: '' }));
  await page.route('**/data/portada-turnos.json', r => turnos ? r.fulfill({ json: turnos }) : r.fulfill({ status: 404, body: '' }));
  await page.goto('/');
  await esperarCatalogo(page);
}
const enlaces = page => page.locator('.bloque').first().locator('.card-img-wrap').evaluateAll(l => l.map(a => a.getAttribute('href')));
const esperados = (l, a, b) => l.slice(a, b).map(r => `/disco/${r.ficha}`);

test('la portada muestra bloques de 8, 4 por fila en la compu y 2 en el celular', async ({ page }) => {
  await page.goto('/');
  await esperarCatalogo(page);
  const bloques = page.locator('.bloque');
  expect(await bloques.count()).toBeGreaterThan(0);
  await expect(bloques.first().locator('.card')).toHaveCount(8);
  const filas = await bloques.first().locator('.card').evaluateAll(l => new Set(l.map(c => Math.round(c.getBoundingClientRect().top))).size);
  expect(filas).toBe(page.viewportSize().width > 760 ? 2 : 4);
  await expect(page.locator('#grid .card')).toHaveCount(60);
  expect(await anchoExcedido(page)).toBeLessThanOrEqual(0);
});

test('cada lunes salen los 8 siguientes por visitas', async ({ page }) => {
  const jazz = deGenero('Jazz'), t = turno('Jazz', '2026-12-28');
  await abrir(page, [bloque()], t);
  expect(await enlaces(page)).toEqual(esperados(jazz, 0, 8));
  // Domingo a la noche todavía es la primera semana; el lunes a la 0:01 cambia.
  await abrir(page, [bloque()], t, '2027-01-03T23:59:00-03:00');
  expect(await enlaces(page)).toEqual(esperados(jazz, 0, 8));
  await abrir(page, [bloque()], t, '2027-01-04T00:01:00-03:00');
  expect(await enlaces(page)).toEqual(esperados(jazz, 8, 16));
  await abrir(page, [bloque()], t, '2027-01-12T12:00:00-03:00');
  expect(await enlaces(page)).toEqual(esperados(jazz, 16, 24));
});

test('un disco vendido deja el lugar al siguiente', async ({ page }) => {
  const jazz = deGenero('Jazz'), t = turno('Jazz', '2026-12-28');
  t.bloques.x1.cola.splice(2, 0, '999');
  await abrir(page, [bloque()], t);
  expect(await enlaces(page)).toEqual(esperados(jazz, 0, 8));
});

test('"Ver los" abre la lista con los filtros del bloque y "Todos" vuelve a la portada', async ({ page }) => {
  await abrir(page, [bloque({ decada: '1970' })], null);
  const n = catalogo().filter(r => r.genero === 'Jazz' && parseInt(r.anio, 10) >= 1970 && parseInt(r.anio, 10) < 1980).length;
  await page.locator('.bloque-cab a').click();
  await expect(page.locator('#bloques')).toBeHidden();
  expect(await contador(page)).toBe(n);
  await expect(page).toHaveURL(/genero=Jazz.*decada=1970/);
  await page.locator('#btn-reset').evaluate(b => b.click());
  await expect(page.locator('#bloques')).toBeVisible();
});

test('al buscar, filtrar u ordenar se ve la lista de siempre', async ({ page }) => {
  await abrir(page, [bloque()], null);
  await elegir(page, 'filter-sort', 'visits');
  await expect(page.locator('#bloques')).toBeHidden();
  await elegir(page, 'filter-sort', 'new');
  await expect(page.locator('#bloques')).toBeVisible();
  await page.locator('#search').fill('beatles');
  await expect(page.locator('#bloques')).toBeHidden();
});

test('las fechas prenden y apagan un bloque', async ({ page }) => {
  const b = [bloque({ desde: '2027-01-04', hasta: '2027-01-18' })];
  await abrir(page, b, null, '2027-01-03T12:00:00-03:00');
  await expect(page.locator('#bloques')).toBeHidden();
  await abrir(page, b, null, '2027-01-18T23:00:00-03:00');
  await expect(page.locator('.bloque')).toHaveCount(1);
  await abrir(page, b, null, '2027-01-19T00:30:00-03:00');
  await expect(page.locator('#bloques')).toBeHidden();
});

test('sin archivo, o con el archivo roto, la portada es la lista de antes', async ({ page }) => {
  await abrir(page, null, null);
  await expect(page.locator('#bloques')).toBeHidden();
  await page.unroute('**/data/portada.json');
  await page.route('**/data/portada.json', r => r.fulfill({ body: '{roto' }));
  await page.reload();
  await esperarCatalogo(page);
  await expect(page.locator('#bloques')).toBeHidden();
  await expect(page.locator('#grid .card')).toHaveCount(60);
});
