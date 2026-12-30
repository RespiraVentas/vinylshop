// Estilos (subgéneros) dentro del género: solo en la compu; el celular queda como estaba.
'use strict';
const { test, expect } = require('@playwright/test');
const { catalogo, contador, esperarCatalogo } = require('./ayuda');

const cuantos = f => catalogo().filter(f).length;
// Hasta la primera corrida de actualizar.bat el catálogo no trae subgéneros.
test.skip(() => !catalogo().some(r => r.subgenero), 'el catálogo todavía no tiene subgéneros');

test('elegir dos estilos suma sus discos y queda en la dirección', async ({ page, isMobile }) => {
  test.skip(isMobile, 'es de la compu');
  await page.goto('/?genero=Jazz');
  await esperarCatalogo(page);
  for (const e of ['Jazz Moderno', 'Voces del Jazz']) await page.locator('.est-casilla', { hasText: e }).click();
  const n = cuantos(r => r.genero === 'Jazz' && ['Jazz Moderno', 'Voces del Jazz'].includes(r.subgenero));
  await expect.poll(() => contador(page)).toBe(n);
  await page.reload();
  await esperarCatalogo(page);
  await expect.poll(() => contador(page)).toBe(n);
  await page.locator('.est-marca').first().click();
  await expect.poll(() => contador(page)).toBe(cuantos(r => r.genero === 'Jazz' && r.subgenero === 'Voces del Jazz'));
});

test('cambiar de género vacía los estilos elegidos', async ({ page, isMobile }) => {
  test.skip(isMobile, 'es de la compu');
  await page.goto('/?genero=Jazz&estilo=Jazz+Moderno');
  await esperarCatalogo(page);
  await page.locator('#filter-genre').selectOption('Tango');
  await expect.poll(() => contador(page)).toBe(cuantos(r => r.genero === 'Tango'));
  await expect(page).not.toHaveURL(/estilo=/);
  await expect(page.locator('.est-marca')).toHaveCount(0);
});

test('la columna muestra todos los géneros y abre los estilos del que se toca', async ({ page, isMobile }) => {
  test.skip(isMobile, 'es de la compu');
  await page.goto('/');
  await esperarCatalogo(page);
  const generos = new Set(catalogo().map(r => r.genero).filter(Boolean)).size;
  await expect(page.locator('.est-fila')).toHaveCount(generos + 1);
  await page.locator('.est-fila', { hasText: 'Tango' }).click();
  await expect.poll(() => contador(page)).toBe(cuantos(r => r.genero === 'Tango'));
  await expect(page.locator('#filter-genre')).toHaveValue('Tango');
  await expect(page.locator('.est-abierto .est-casilla').first()).toBeVisible();
  await page.locator('.est-fila', { hasText: 'Infantil' }).click();
  await expect(page.locator('.est-abierto')).toHaveCount(0);
  await page.locator('.est-fila', { hasText: 'Infantil' }).click();
  await expect.poll(() => contador(page)).toBe(catalogo().length);
});

test('lo que daría 0 discos no se puede marcar', async ({ page, isMobile }) => {
  test.skip(isMobile, 'es de la compu');
  // Un género y un origen donde algún estilo se queda sin discos.
  const disc = catalogo().filter(r => r.genero && r.origen && r.subgenero);
  const estilos = f => new Set(disc.filter(f).map(r => r.subgenero));
  const caso = disc.find(r => estilos(x => x.genero === r.genero).size >
    estilos(x => x.genero === r.genero && x.origen === r.origen).size);
  test.skip(!caso, 'ninguna combinación deja un estilo en 0');
  await page.goto('/?' + new URLSearchParams({ genero: caso.genero, origen: caso.origen }));
  await esperarCatalogo(page);
  const con = estilos(r => r.genero === caso.genero && r.origen === caso.origen);
  const casillas = await page.locator('.est-casilla input').all();
  expect(casillas.length).toBe(estilos(r => r.genero === caso.genero).size);
  for (const c of casillas) expect(await c.isDisabled()).toBe(!con.has(await c.inputValue()));
});

test('los géneros salen en el orden elegido, con todos los del catálogo', async ({ page }) => {
  await page.goto('/');
  await esperarCatalogo(page);
  const lista = await page.locator('#filter-genre option').evaluateAll(o => o.map(x => x.value).filter(Boolean));
  expect(lista.slice(0, 3)).toEqual(['Rock - Pop', 'ROCK ARGENTINO', 'Cumbia y Cuarteto']);
  expect(lista.indexOf('Easy Listening')).toBeGreaterThan(lista.indexOf('Jazz'));
  expect([...lista].sort()).toEqual([...new Set(catalogo().map(r => r.genero).filter(Boolean))].sort());
});

test('el celular queda como estaba, sin columna ni estilos', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'es del celular');
  await page.goto('/?genero=Jazz');
  await esperarCatalogo(page);
  await expect(page.locator('.est-columna:visible, .est-casilla:visible')).toHaveCount(0);
  await expect(page.locator('#filter-genre')).toBeVisible();
  await expect(page.locator('main .col-banner')).toHaveCount(0);
  await expect.poll(() => contador(page)).toBe(cuantos(r => r.genero === 'Jazz'));
});
