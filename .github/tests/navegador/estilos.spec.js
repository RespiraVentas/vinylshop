// Estilos (subgéneros) dentro del género: columna en la compu, hoja en el celular.
'use strict';
const { test, expect } = require('@playwright/test');
const { catalogo, contador, esperarCatalogo } = require('./ayuda');

const cuantos = f => catalogo().filter(f).length;
// Hasta la primera corrida de actualizar.bat el catálogo no trae subgéneros.
test.skip(() => !catalogo().some(r => r.subgenero), 'el catálogo todavía no tiene subgéneros');

test('elegir dos estilos suma sus discos y queda en la dirección', async ({ page, isMobile }) => {
  await page.goto('/?genero=Jazz');
  await esperarCatalogo(page);
  if (isMobile) await page.locator('.est-boton').click();
  for (const e of ['Jazz Moderno', 'Voces del Jazz']) await page.locator('.est-casilla', { hasText: e }).click();
  const n = cuantos(r => r.genero === 'Jazz' && ['Jazz Moderno', 'Voces del Jazz'].includes(r.subgenero));
  if (isMobile) {
    await expect(page.locator('.est-ver')).toHaveText(`Ver ${n} discos`);
    await page.locator('.est-ver').click();
    await expect(page.locator('.est-hoja')).toHaveCount(0);
    await expect(page.locator('.est-boton')).toContainText('2 elegidos');
  }
  await expect.poll(() => contador(page)).toBe(n);
  await page.reload();
  await esperarCatalogo(page);
  await expect.poll(() => contador(page)).toBe(n);
  await page.locator('.est-marca').first().click();
  await expect.poll(() => contador(page)).toBe(cuantos(r => r.genero === 'Jazz' && r.subgenero === 'Voces del Jazz'));
});

test('cambiar de género vacía los estilos elegidos', async ({ page }) => {
  await page.goto('/?genero=Jazz&estilo=Jazz+Moderno');
  await esperarCatalogo(page);
  await page.locator('#filter-genre').selectOption('Tango');
  await expect.poll(() => contador(page)).toBe(cuantos(r => r.genero === 'Tango'));
  await expect(page).not.toHaveURL(/estilo=/);
  await expect(page.locator('.est-marca')).toHaveCount(0);
});

test('la columna muestra todos los géneros y abre los estilos del que se toca', async ({ page, isMobile }) => {
  await page.goto('/');
  await esperarCatalogo(page);
  if (isMobile) {
    await expect(page.locator('.est-columna:visible, .est-boton:visible')).toHaveCount(0);
    await expect(page.locator('.est-pastilla').first()).toBeInViewport();
    await page.locator('.est-pastilla', { hasText: 'Clásica' }).click();
    await expect.poll(() => contador(page)).toBe(cuantos(r => r.genero === 'Clásica'));
    await expect(page.locator('.est-boton')).toBeVisible();
    return;
  }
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
  await page.goto('/?genero=Jazz');
  await esperarCatalogo(page);
  if (isMobile) await page.locator('.est-boton').click();
  const artista = page.locator('input[data-tipo="artista"]').first();
  const slug = await artista.inputValue();
  await artista.check({ force: true });
  const con = new Set(catalogo().filter(r => r.genero === 'Jazz' && r.artistaSlug === slug).map(r => r.subgenero));
  for (const e of await page.locator('input[data-tipo="estilo"]').all()) {
    expect(await e.isDisabled()).toBe(!con.has(await e.inputValue()));
  }
});
