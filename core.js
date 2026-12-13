/* BOTIQUÍN · lógica pura (sin red ni DOM): lectura de códigos de envase y utilidades.
   Se carga en el navegador (window.BotiquinCore) y en Node para los tests. */
(function (root) {
  'use strict';

  var GS = '\x1d';
  // Identificadores de aplicación GS1 que nos interesan.
  var FIXED = { '00': 18, '01': 14, '02': 14, '11': 6, '12': 6, '13': 6, '15': 6, '16': 6, '17': 6, '20': 2 };
  var VAR2 = ['10', '21', '22', '30', '37'];
  var VAR3 = ['240', '241', '242', '250', '251', '253', '254', '255', '400', '401', '710', '711', '712', '713', '714'];

  function pad(n) { return String(n).padStart(2, '0'); }
  function isoDate(y, m, d) { return y + '-' + pad(m) + '-' + pad(d); }
  function lastDay(y, m) { return new Date(y, m, 0).getDate(); }

  /* Lee una cadena GS1 con o sin paréntesis. Devuelve {AI: valor} o null. */
  function gs1(s) {
    var out = {}, n = 0, m;
    if (/^\(\d{2,4}\)/.test(s)) {
      var re = /\((\d{2,4})\)([^(]*)/g;
      while ((m = re.exec(s))) { out[m[1]] = m[2].replace(/\x1d/g, '').trim(); n++; }
      return n ? out : null;
    }
    var i = 0;
    while (i < s.length) {
      if (s[i] === GS) { i++; continue; }
      var a2 = s.substr(i, 2), a3 = s.substr(i, 3), ai, len = 0, variable = false;
      if (FIXED[a2]) { ai = a2; len = FIXED[a2]; }
      else if (VAR3.indexOf(a3) > -1) { ai = a3; variable = true; }
      else if (VAR2.indexOf(a2) > -1) { ai = a2; variable = true; }
      else break;
      i += ai.length;
      if (!variable) { out[ai] = s.substr(i, len); i += len; }
      else {
        var j = s.indexOf(GS, i);
        if (j < 0) j = s.length;
        out[ai] = s.slice(i, j); i = j;
      }
      n++;
    }
    return n ? out : null;
  }

  /* AAMMDD -> 'AAAA-MM-DD'. Día 00 significa "fin de mes". */
  function expFrom(yymmdd) {
    var m = /^(\d{2})(\d{2})(\d{2})$/.exec(yymmdd || '');
    if (!m) return null;
    var y = 2000 + +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12) return null;
    if (d === 0 || d > lastDay(y, mo)) d = lastDay(y, mo);
    return isoDate(y, mo, d);
  }

  /* Si el lector omitió el separador GS, un campo variable se "come" a los siguientes.
     Rescata la caducidad buscando 17AAMMDD con aspecto razonable. */
  function rescueExp(s, nowYear) {
    var tail = s.slice(16), re = /17(\d{2})(0[1-9]|1[0-2])(\d{2})/g, m, best = null;
    while ((m = re.exec(tail))) {
      var y = 2000 + +m[1];
      if (y < nowYear - 3 || y > nowYear + 12) continue;
      var rest = tail.slice(m.index + 8);
      if (rest === '' || /^(10|21|712)/.test(rest)) best = expFrom(m[1] + m[2] + m[3]);
    }
    return best;
  }

  /* Código Nacional (España). PC tipo NTIN/EAN: 847000 + CN(6) + dígito de control. */
  function cnFrom(gtin, ai712) {
    var m;
    if (ai712 && /^\d{7}$/.test(ai712)) return { cn6: ai712.slice(0, 6), cn7: ai712 };
    if (gtin && (m = /^0?847000(\d{6})(\d)$/.exec(gtin))) return { cn6: m[1], cn7: m[1] + m[2] };
    return null;
  }

  /* NDC de EE. UU. a partir de un UPC-A / GTIN que empieza por 3 (para openFDA). */
  function ndcVariants(gtin) {
    var s = String(gtin || '').replace(/^0+/, '');
    if (s.length !== 12 || s[0] !== '3') return [];
    var d = s.slice(1, 11);
    return [d.slice(0, 4) + '-' + d.slice(4, 8) + '-' + d.slice(8),
            d.slice(0, 5) + '-' + d.slice(5, 8) + '-' + d.slice(8),
            d.slice(0, 5) + '-' + d.slice(5, 9) + '-' + d.slice(9)];
  }

  /* Interpreta lo que devuelve el lector. */
  function parseCode(raw, nowYear) {
    nowYear = nowYear || new Date().getFullYear();
    // ZXing entrega los GS1 con un GS (FNC1) inicial: se quita antes de interpretar.
    var s = String(raw == null ? '' : raw).replace(/^[\x1d\s]+/, '').replace(/^\](d2|C1|E0|E1)/, '').replace(/^[\x1d\s]+/, '').trim();
    var res = { raw: s, kind: 'text', gtin: null, cn6: null, cn7: null, exp: null, lot: null, ndcs: [] };
    var a = null;
    // QR del prospecto impreso en la caja: enlace a CIMA con el nº de registro.
    var um = /cima\.aemps\.es\/cima\/dochtml\/(?:p|ft)\/(\d{4,8})\//i.exec(s);
    if (um) { res.kind = 'url'; res.nreg = um[1]; return res; }
    if (/^\(\d{2,4}\)/.test(s) || /^(01|02|10|17|21)/.test(s) && s.length > 14 && !/^\d{13}$/.test(s)) a = gs1(s);
    if (a && (a['01'] || a['02'])) {
      res.kind = 'gs1';
      res.gtin = a['01'] || a['02'];
      res.exp = a['17'] ? expFrom(a['17']) : null;
      if (!res.exp && /^(\(|01|02)/.test(s) && s.indexOf('(') !== 0) res.exp = rescueExp(s, nowYear);
      if (a['10'] && a['10'].length <= 20) res.lot = a['10'];
      var cn = cnFrom(res.gtin, a['712']);
      if (cn) { res.cn6 = cn.cn6; res.cn7 = cn.cn7; }
    } else if (/^\d{8}$|^\d{12,14}$/.test(s)) {
      res.kind = 'ean';
      res.gtin = s.padStart(14, '0');
      var cn2 = cnFrom(res.gtin, null);
      if (cn2) { res.cn6 = cn2.cn6; res.cn7 = cn2.cn7; }
    }
    if (res.gtin) res.ndcs = ndcVariants(res.gtin);
    return res;
  }

  /* ---------- Textos ---------- */
  function nice(s) {
    s = String(s || '').replace(/\s+/g, ' ').trim();
    // CIMA escribe los nombres en mayúsculas pero las unidades (mg, ml) en minúsculas.
    var words = s.split(' ').filter(function (w) { return w.replace(/[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g, '').length >= 3; });
    var upper = words.filter(function (w) { return w === w.toUpperCase(); }).length;
    if (words.length && upper / words.length >= 0.6) s = s.toLowerCase();
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function clip(s, n) {
    s = String(s || '');
    if (s.length <= n) return s;
    var c = s.slice(0, n - 1), k = c.lastIndexOf(' ');
    if (k > n * 0.6) c = c.slice(0, k);
    return c.replace(/[ ,;:.]+$/, '') + '…';
  }
  function htmlToText(html) {
    html = String(html || '');
    if (typeof DOMParser !== 'undefined') {
      return (new DOMParser().parseFromString(html.replace(/<\/(p|li|h\d|div|br)>/gi, '$& '), 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim();
    }
    return html.replace(/<\/(p|li|h\d|div)>/gi, ' ').replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  }
  /* Primera frase útil de "Qué es X y para qué se utiliza". */
  function describe(text) {
    text = String(text || '').replace(/\s+/g, ' ').trim()
      .replace(/^1\.?\s*qu[eé] es .{0,160}? y para qu[eé] se utiliza\s*/i, '');
    var parts = text.split(/(?<=[.!?])\s+/);
    var re = /(se utiliza|se usa|se emplea|est[aá] indicad|indicad[oa]s? (para|en)|sirve para|se prescribe)/i;
    var hit = '';
    for (var i = 0; i < parts.length; i++) if (re.test(parts[i])) { hit = parts[i]; break; }
    return clip((hit || parts[0] || '').trim(), 140);
  }
  function catFromATC(code) {
    code = String(code || '').toUpperCase();
    var map = [['N02', 'dolor'], ['M01', 'dolor'], ['M02', 'dolor'], ['A02', 'estomago'], ['A03', 'estomago'],
               ['A06', 'estomago'], ['A07', 'estomago'], ['A09', 'estomago'], ['R06', 'alergia'], ['R01', 'alergia'],
               ['R02', 'alergia'], ['R05', 'alergia'], ['D', 'heridas']];
    for (var i = 0; i < map.length; i++) if (code.indexOf(map[i][0]) === 0) return map[i][1];
    return 'otros';
  }
  /* Descripción de reserva: principio activo + grupo ATC (nivel 3). */
  function fallbackDesc(det) {
    var pa = (det.principiosActivos || []).map(function (p) { return nice(p.nombre); }).filter(Boolean);
    var atcs = det.atcs || [], g = null;
    for (var i = 0; i < atcs.length; i++) if (atcs[i].nivel === 3) { g = atcs[i]; break; }
    if (!g) for (var k = 0; k < atcs.length; k++) if (atcs[k].nivel === 4) { g = atcs[k]; break; }
    var parts = [];
    if (pa.length) parts.push(pa.slice(0, 3).join(', '));
    if (g && g.nombre) parts.push(nice(g.nombre));
    return clip(parts.join('. '), 140);
  }

  root.BotiquinCore = {
    parseCode: parseCode, gs1: gs1, expFrom: expFrom, cnFrom: cnFrom, ndcVariants: ndcVariants,
    nice: nice, clip: clip, htmlToText: htmlToText, describe: describe, catFromATC: catFromATC, fallbackDesc: fallbackDesc
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.BotiquinCore;
})(typeof window !== 'undefined' ? window : globalThis);
