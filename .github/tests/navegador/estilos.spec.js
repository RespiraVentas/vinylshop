// Estilos (subgéneros) dentro del género: en la compu, una columna; en el
// celular, dos tiras que se corren con el dedo.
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

// ── Celular ───────────────────────────────────────────────────────────────────
const boton = (page, tira, valor) => page.locator(`#tira-${tira} [data-valor="${valor}"]`);
const elegidos = page => page.locator('#tira-estilos [aria-pressed="true"]').allTextContents();

test.describe('celular', () => {
  test.beforeEach(({ isMobile }) => { test.skip(!isMobile, 'es del celular'); });

  test('la tira tiene todos los géneros en orden y la segunda aparece al tocar uno', async ({ page }) => {
    await page.goto('/');
    await esperarCatalogo(page);
    const lista = await page.locator('#filter-genre option').evaluateAll(o => o.map(x => x.value));
    expect(await page.locator('#tira-generos button').evaluateAll(b => b.map(x => x.dataset.valor))).toEqual(lista);
    await expect(page.locator('#tira-estilos')).toBeHidden();
    await expect(page.locator('.est-columna:visible, .discount-banner:visible, .filters-bar:visible')).toHaveCount(0);

    await boton(page, 'generos', 'Rock - Pop').click();
    await expect.poll(() => contador(page)).toBe(cuantos(r => r.genero === 'Rock - Pop'));
    await expect(page.locator('#celu-nombre')).toHaveText('Rock - Pop');
    const n = {};
    catalogo().filter(r => r.genero === 'Rock - Pop' && r.subgenero).forEach(r => { n[r.subgenero] = (n[r.subgenero] || 0) + 1; });
    const nombres = await page.locator('#tira-estilos button').allTextContents();
    expect(nombres[0]).toBe('Todo');
    expect(nombres.slice(1).map(e => n[e])).toEqual(Object.values(n).sort((a, b) => b - a));
  });

  test('un subgénero por vez, y "Todo" lo saca', async ({ page }) => {
    await page.goto('/?genero=Jazz');
    await esperarCatalogo(page);
    for (const e of ['Jazz Argentino', 'Jazz Moderno']) {
      await boton(page, 'estilos', e).click();
      await expect.poll(() => contador(page)).toBe(cuantos(r => r.genero === 'Jazz' && r.subgenero === e));
      expect(await elegidos(page)).toEqual([e]);
      await expect(page.locator('#celu-nombre')).toHaveText(e);
    }
    await boton(page, 'estilos', '').click();
    await expect.poll(() => contador(page)).toBe(cuantos(r => r.genero === 'Jazz'));
    await expect(page).not.toHaveURL(/estilo=/);
  });

  test('cambiar de género limpia el subgénero, vuelve la tira al principio y sube la página', async ({ page }) => {
    await page.goto('/?genero=Rock+-+Pop&estilo=Blues');
    await esperarCatalogo(page);
    expect(await page.locator('#tira-estilos').evaluate(t => t.scrollLeft)).toBeGreaterThan(100);
    await page.evaluate(() => window.scrollTo({ top: 1500, behavior: 'instant' }));
    await boton(page, 'generos', 'Folklore').click();
    await expect.poll(() => contador(page)).toBe(cuantos(r => r.genero === 'Folklore'));
    expect(await page.locator('#tira-estilos').evaluate(t => t.scrollLeft)).toBe(0);
    expect(await elegidos(page)).toEqual(['Todo']);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await boton(page, 'generos', 'Infantil').click();
    await expect(page.locator('#tira-estilos')).toBeHidden();
  });

  test('entrando por un link, el género y el subgénero elegidos quedan a la vista', async ({ page }) => {
    for (const [g, e] of [['Rock - Pop', 'Blues'], ['Humor - Recitados - Deportes', 'Deportes']]) {
      await page.goto('/?' + new URLSearchParams({ genero: g, estilo: e }));
      await esperarCatalogo(page);
      const ancho = page.viewportSize().width;
      for (const b of [boton(page, 'generos', g), boton(page, 'estilos', e)]) {
        await expect(b).toHaveAttribute('aria-pressed', 'true');
        const c = await b.boundingBox();
        expect(c.x).toBeGreaterThanOrEqual(0);
        expect(c.x + c.width).toBeLessThanOrEqual(ancho);
      }
    }
  });

  test('el último botón a la vista queda cortado en el borde', async ({ page }) => {
    for (const width of [360, 375, 390, 412, 430]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      await esperarCatalogo(page);
      for (const g of ['', 'Rock - Pop', 'Tango']) {
        if (g) await boton(page, 'generos', g).click();
        const ok = await page.locator(g ? '#tira-estilos' : '#tira-generos').evaluate(t =>
          [...t.children].some(b => { const c = b.getBoundingClientRect(); return innerWidth - c.left >= 20 && c.right - innerWidth >= 10; }));
        expect(ok, `${width} px, ${g || 'inicio'}`).toBe(true);
      }
    }
  });

  test('un subgénero que daría 0 discos se ve gris', async ({ page }) => {
    await page.goto('/?genero=Jazz&origen=Brasil');
    await page.waitForFunction(() => document.querySelectorAll('#tira-estilos button').length);
    const con = new Set(catalogo().filter(r => r.genero === 'Jazz' && r.origen === 'Brasil').map(r => r.subgenero));
    for (const b of await page.locator('#tira-estilos button:not([data-valor=""])').all())
      expect(await b.isDisabled()).toBe(!con.has(await b.textContent()));
  });

  test('el panel de filtros: "Atrás" lo cierra sin salir y lo elegido queda en la dirección', async ({ page }) => {
    await page.goto('/?genero=Tango');
    await esperarCatalogo(page);
    await page.locator('#abrir-filtros').click();
    await page.locator('[data-de="filter-decade"] [data-valor="1970"]').click();
    await expect(page.locator('#panel-ver')).toContainText(/\d+ discos/);
    await page.goBack();
    await expect(page.locator('#panel-filtros')).toBeHidden();
    await expect(page).toHaveURL(/genero=Tango&decada=1970/);
    await expect(page.locator('#abrir-filtros')).toHaveText('Filtros (1)');
    await page.locator('#grid .card-img-wrap').first().click();
    await expect(page.locator('#modal-overlay')).toHaveClass(/open/);
    await page.goBack();
    await expect(page.locator('#modal-overlay')).not.toHaveClass(/open/);
    await expect(page).toHaveURL(/genero=Tango&decada=1970$/);
  });

  test('el cartel de colecciones va después de los discos', async ({ page }) => {
    await page.goto('/');
    await esperarCatalogo(page);
    expect(await page.evaluate(() => document.querySelector('main').nextElementSibling.className)).toBe('col-banner');
    await expect(page.locator('.footer-celu')).toContainText(/Más de [\d.]+ discos/);
  });
});
