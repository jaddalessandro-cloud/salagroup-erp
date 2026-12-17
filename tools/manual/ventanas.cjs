/**
 * Ayudas para manejar desde Playwright las ventanas de carga de Gastos, Compras y Pagos, Facturación y Cuentas corrientes
 * (dialog.lb-dlg): las usan la carga de datos de ejemplo (cargar.cjs) y las capturas (capturar.cjs) del manual.
 * Cada campo se busca por su rótulo, como lo lee una persona.
 *
 *   const V = require('./ventanas.cjs')(page);
 */
const DLG = 'dialog.lb-dlg[open]';

module.exports = (p) => {
  /** Toca un botón visible de una sección (por su texto) y espera la ventana. */
  const boton = async (sec, texto) => {
    await p.locator(`#${sec} button:visible`, { hasText: texto }).first().click();
    await p.waitForSelector(DLG, { timeout: 15000 }); await p.waitForTimeout(150);
  };
  /** Toca un botón del renglón de una lista que contiene `tiene` y espera la ventana. */
  const botonFila = async (sec, tiene, texto) => {
    const ok = await p.evaluate(({ sec, tiene, texto }) => {
      const tr = [...document.querySelectorAll(`#${sec} tbody tr`)].find((t) => t.offsetParent !== null && t.textContent.includes(tiene));
      const b = tr && [...tr.querySelectorAll('button')].find((x) => x.textContent.trim() === texto);
      if (b) b.click(); return !!b;
    }, { sec, tiene, texto });
    if (!ok) throw new Error(`no está el botón «${texto}» en el renglón de «${tiene}» (${sec})`);
    await p.waitForSelector(DLG, { timeout: 15000 }); await p.waitForTimeout(150);
  };
  /** Pone un valor en el campo cuyo rótulo empieza con `rot`. Devuelve '' o lo que falló. */
  const poner = (rot, valor) => p.evaluate(({ rot, valor, DLG }) => {
    const d = document.querySelector(DLG); if (!d) return 'no hay una ventana abierta';
    const l = [...d.querySelectorAll('label')].find((x) => x.offsetParent !== null && ((x.firstChild && x.firstChild.textContent) || '').trim().startsWith(rot));
    if (!l) return `no está el campo «${rot}»`;
    const x = l.querySelector('select, input:not([type=search]):not([type=file])') || l.querySelector('input');
    if (!x) return `«${rot}» todavía no tiene dónde escribir`;
    if (x.type === 'checkbox') { if (x.checked !== !!valor) x.click(); return ''; }
    if (x.tagName === 'SELECT') {
      const v = String(valor); const o = [...x.options].find((q) => q.value === v || q.text === v) || [...x.options].find((q) => q.value && q.text.includes(v));
      if (!o) return `«${rot}» no tiene la opción «${valor}» (${[...x.options].map((q) => q.text).slice(0, 8).join(' | ')})`;
      x.value = o.value;
    } else x.value = valor;
    x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); return '';
  }, { rot, valor, DLG });
  /** Llena varios campos en orden: [[rótulo, valor], …]. Los que vienen sin valor se saltean. */
  const llenar = async (campos) => {
    for (const [k, v] of campos) { if (v === undefined || v === null || v === '') continue; const e = await poner(k, v); if (e) throw new Error(e); await p.waitForTimeout(40); }
  };
  /** Marca o desmarca una casilla por el texto que tiene al lado. */
  const casilla = async (texto, on = true) => {
    const e = await p.evaluate(({ texto, on, DLG }) => {
      const d = document.querySelector(DLG);
      const l = [...d.querySelectorAll('label')].find((x) => x.offsetParent !== null && x.textContent.includes(texto) && x.querySelector('input[type=checkbox]'));
      if (!l) return `no está la casilla «${texto}»`;
      const c = l.querySelector('input[type=checkbox]'); if (c.checked !== on) c.click(); return '';
    }, { texto, on, DLG });
    if (e) throw new Error(e); await p.waitForTimeout(80);
  };
  /** Elige el cliente o el proveedor de la ventana por su razón social. */
  const tercero = async (nombre) => {
    const e = await p.evaluate(({ nombre, DLG }) => {
      const s = document.querySelector(`${DLG} .lb-tercero select`); if (!s) return 'la ventana no tiene la lista de fichas';
      const o = [...s.options].find((q) => q.value && q.text.startsWith(nombre)); if (!o) return `«${nombre}» no está en la lista de fichas`;
      s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return '';
    }, { nombre, DLG });
    if (e) throw new Error(e); await p.waitForTimeout(250);
  };
  /** Estación de un gasto: una sola, o «Grupo» (se reparte entre las cuatro en partes iguales). Va después del importe. */
  const estacion = async (nombre, rot = 'Estación') => {
    if (nombre !== 'Grupo' && !Array.isArray(nombre)) { await llenar([[rot, nombre]]); return; }
    await llenar([[rot, 'Varias estaciones']]);
    if (Array.isArray(nombre)) {
      await p.evaluate(({ ids, DLG }) => { document.querySelectorAll(`${DLG} .lb-reparto .imp-est input[type=checkbox]`).forEach((c) => { const on = ids.includes(c.value); if (c.checked !== on) c.click(); }); }, { ids: nombre, DLG });
    }
    await p.waitForTimeout(150);
  };
  /** Datos de un comprobante: punto de venta, número, fechas y neto gravado al 21 % (el IVA y el total se calculan). */
  const comprobante = async ({ letra = 'A', pv, nro, fecha, vence, neto, total }) => {
    await llenar([['Letra', letra], ['Punto de venta', pv], ['Número', nro], ['Fecha del comprobante', fecha], ['Vencimiento', vence]]);
    if (neto) await llenar([['Neto gravado 21', String(neto)], ['IVA 21', String(Math.round(neto * 21) / 100)]]);
    else if (total) await llenar([['Total del comprobante', String(total)]]);
    await p.waitForTimeout(120);
  };
  /** «Ya está pagado» con su fecha, medio y referencia. */
  const pagado = async ({ fecha, medio, referencia }) => {
    await casilla('Ya está pagado'); await llenar([['Fecha del pago', fecha], ['Medio', medio], ['Referencia', referencia]]);
  };
  /** Renglones de una orden de compra: [[producto, cantidad, precio estimado], …]. */
  const renglones = async (rs) => {
    for (let i = 0; i < rs.length; i++) {
      if (i > 0) { await p.locator(`${DLG} .lb-mas-r`).click(); await p.waitForTimeout(120); }
      const e = await p.evaluate(({ i, r, DLG }) => {
        const tr = document.querySelectorAll(`${DLG} .lb-renglones tbody tr`)[i]; if (!tr) return `no está el renglón ${i + 1}`;
        const ins = tr.querySelectorAll('input, select');
        const set = (x, v) => { if (x.readOnly) return ''; if (x.tagName === 'SELECT' && ![...x.options].some((o) => o.value === String(v))) return `el renglón no tiene la opción «${v}»`; x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); return ''; };
        return set(ins[0], r[0]) || set(ins[1], String(r[1])) || set(ins[3], String(r[2]));
      }, { i, r: rs[i], DLG });
      if (e) throw new Error(e);
    }
    await p.waitForTimeout(120);
  };
  /** Recepción: espera la lista del personal, pone lo recibido de cada renglón (o deja lo propuesto) y elige quién recibió. */
  const recibido = async (cantidades, quien) => {
    await p.waitForFunction((DLG) => { const d = document.querySelector(DLG); const l = d && [...d.querySelectorAll('label')].find((x) => /^Recibió/.test(x.textContent)); return !!(l && l.querySelector('select, input')); }, DLG, { timeout: 20000 });
    const e = await p.evaluate(({ cantidades, quien, DLG }) => {
      const d = document.querySelector(DLG);
      const set = (x, v) => { x.value = v; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); };
      if (cantidades) [...d.querySelectorAll('table input[type=number]')].forEach((x, i) => { if (cantidades[i] !== undefined) set(x, String(cantidades[i])); });
      const l = [...d.querySelectorAll('label')].find((x) => /^Recibió/.test(x.textContent)); const x = l.querySelector('select, input');
      if (x.tagName === 'SELECT') { const o = [...x.options].find((q) => q.value && quien.split(' ').every((t) => q.text.includes(t))) || x.options[1]; if (!o) return 'la estación no tiene personal para elegir'; set(x, o.value); } else set(x, quien);
      return '';
    }, { cantidades, quien, DLG });
    if (e) throw new Error(e); await p.waitForTimeout(150);
  };
  /** Marca en la ventana de un pago o un cobro el renglón que contiene `tiene`; con `importe`, aplica solo esa parte. */
  const aplicar = async (tiene, importe) => {
    const e = await p.evaluate(({ tiene, importe, DLG }) => {
      const d = document.querySelector(DLG); const tr = [...d.querySelectorAll('.lb-aplica tbody tr')].find((t) => t.textContent.includes(tiene));
      if (!tr) return `«${tiene}» no figura entre los pendientes (${(d.querySelector('.lb-aplica') || {}).innerText || ''})`.slice(0, 300);
      const c = tr.querySelector('input[type=checkbox]'); if (!c.checked) c.click();
      if (importe) { const n = tr.querySelector('input[type=number]'); n.value = String(importe); n.dispatchEvent(new Event('input', { bubbles: true })); }
      return '';
    }, { tiene, importe, DLG });
    if (e) throw new Error(e); await p.waitForTimeout(120);
  };
  /** Envía la ventana (con el botón de ese rótulo, o el principal). Devuelve '' si cerró o el mensaje que quedó a la vista. */
  const enviar = async (rotulo) => {
    if (rotulo) await p.locator(`${DLG} .ci-pie button`, { hasText: rotulo }).first().click(); else await p.locator(`${DLG} .ci-pie button[type=submit]`).click();
    for (let i = 0; i < 200; i++) {
      await p.waitForTimeout(150);
      const e = await p.evaluate((DLG) => { const d = document.querySelector(DLG); if (!d) return { cerro: true }; const er = d.querySelector('.ci-err'); const b = d.querySelector('.ci-pie button[type=submit]'); return { cerro: false, err: er && !er.hidden ? er.textContent : '', ocupado: !!(b && b.disabled) }; }, DLG);
      if (e.cerro) { await p.waitForTimeout(350); return ''; }
      if (e.err && !e.ocupado) return e.err;
    }
    return 'la ventana no cerró ni dio un mensaje';
  };
  /** Envía y, si la ventana no cerró, falla con el mensaje (para la carga de ejemplo). */
  const guardar = async (que, rotulo) => { const e = await enviar(rotulo); if (e) { await cerrar(); throw new Error(`${que} → ${e}`); } };
  const cerrar = async () => { await p.evaluate(() => document.querySelectorAll('dialog.lb-dlg[open], dialog.cf-dlg[open]').forEach((d) => d.close())); await p.waitForTimeout(250); };
  return { DLG, boton, botonFila, poner, llenar, casilla, tercero, estacion, comprobante, pagado, renglones, recibido, aplicar, enviar, guardar, cerrar };
};
