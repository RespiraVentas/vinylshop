// La búsqueda no queda trabada con un filtro, y los relacionados van por subgénero.
'use strict';
const { test, expect, catalogo, sinAcentos, cuantosEncuentra, esperarCatalogo, contador, elegir } = require('./ayuda');

const id = r => ((r.url || '').match(/MLA-?(\d+)/) || [])[1];

test('buscar con otro género marcado busca en todos', async ({ page }) => {
  await page.goto('/');
  await esperarCatalogo(page);
  await elegir(page, 'filter-genre', 'Clásica');
  await page.locator('#search').fill('charly garcia');
  await expect(page.locator('#filter-genre')).toHaveValue('');
  await expect(page.locator('#grid .card').first()).toBeVisible();
  expect(await contador(page)).toBe(cuantosEncuentra('charly garcia'));
});

test('elegir un género donde no está lo buscado borra la búsqueda', async ({ page }) => {
  await page.goto('/?q=charly+garcia');
  await esperarCatalogo(page);
  await elegir(page, 'filter-genre', 'Clásica');
  await expect(page.locator('#search')).toHaveValue('');
  expect(await contador(page)).toBe(catalogo().filter(r => r.genero === 'Clásica').length);
});

test('si lo buscado está en el género, se mantienen los dos', async ({ page }) => {
  await page.goto('/?q=charly+garcia');
  await esperarCatalogo(page);
  await elegir(page, 'filter-genre', 'ROCK ARGENTINO');
  await expect(page.locator('#search')).toHaveValue('charly garcia');
  expect(await contador(page)).toBeGreaterThan(0);
});

test('algo que no existe no borra los filtros', async ({ page }) => {
  await page.goto('/');
  await esperarCatalogo(page);
  await elegir(page, 'filter-genre', 'Clásica');
  await page.locator('#search').fill('zzqxw');
  await expect(page.locator('#empty')).toBeVisible();
  await expect(page.locator('#filter-genre')).toHaveValue('Clásica');
});

test('los relacionados son del mismo artista o del mismo subgénero', async ({ page }) => {
  const cat = catalogo(), porFicha = new Map(cat.map(r => [r.ficha, r]));
  const cuantos = r => cat.filter(x => x.genero === r.genero && x.subgenero === r.subgenero).length;
  const elegidos = [cat.find(r => /^varios artistas$/i.test(r.artista) && cuantos(r) > 8),
    cat.find(r => r.genero === 'Jazz' && cuantos(r) > 8), cat.find(r => r.genero === 'ROCK ARGENTINO' && cuantos(r) > 8)];
  for (const r of elegidos) {
    await page.goto('/?id=' + id(r));
    const links = page.locator('#modal-related .related-card');
    await expect(links).toHaveCount(4);
    for (const h of await links.evaluateAll(l => l.map(a => a.getAttribute('href')))) {
      const x = porFicha.get(decodeURIComponent(h.replace('/disco/', '')));
      const mismoArtista = !/^varios/i.test(r.artista) && sinAcentos(x.artista) === sinAcentos(r.artista);
      expect(mismoArtista || (x.genero === r.genero && x.subgenero === r.subgenero), `${r.titulo} → ${x.titulo}`).toBe(true);
    }
  }
});
