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

test('un género sin estilos y el catálogo entero se ven como siempre', async ({ page }) => {
  for (const u of ['/', '/?genero=Infantil']) {
    await page.goto(u);
    await esperarCatalogo(page);
    await expect(page.locator('.est-columna:visible, .est-boton:visible')).toHaveCount(0);
  }
});
