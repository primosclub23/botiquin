/* BOTIQUÍN · fuentes de datos de medicamentos (red).
   Orden de búsqueda para un código escaneado:
     1) CIMA (AEMPS, España) por Código Nacional  -> cualquier medicamento autorizado en España
     2) openFDA NDC (EE. UU.) si el código es un UPC/NDC americano
   Para búsqueda por nombre: CIMA por nombre comercial y por principio activo.
   Todas las funciones reciben fetch por parámetro para poder probarlas sin red. */
(function (root) {
  'use strict';
  var CIMA = 'https://cima.aemps.es/cima/rest/';
  var FDA = 'https://api.fda.gov/drug/ndc.json';

  function make(fetchFn, core) {
    var cache = {};

    function getJSON(url) {
      return fetchFn(url, { headers: { Accept: 'application/json' } }).then(function (r) {
        if (r.status === 404 || r.status === 204) return null;
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.text().then(function (t) { return t ? JSON.parse(t) : null; });
      });
    }

    function cimaByCN(p) {
      var cns = [p.cn6, p.cn7].filter(Boolean), i = 0;
      function next() {
        if (i >= cns.length) return Promise.resolve(null);
        return getJSON(CIMA + 'medicamentos?cn=' + encodeURIComponent(cns[i++])).then(function (j) {
          var m = j && j.resultados && j.resultados[0];
          return m || next();
        });
      }
      return next();
    }

    function cimaDetail(nreg) {
      return getJSON(CIMA + 'medicamento?nregistro=' + encodeURIComponent(nreg)).catch(function () { return null; });
    }

    /* "Qué es y para qué se utiliza" del prospecto (sección 1). */
    function prospectoUso(nreg) {
      return getJSON(CIMA + 'docSegmentado/secciones/2?nregistro=' + encodeURIComponent(nreg)).then(function (secs) {
        var list = Array.isArray(secs) ? secs : (secs && secs.resultados) || [];
        var s1 = null;
        for (var i = 0; i < list.length; i++) {
          var t = String(list[i].titulo || ''), n = String(list[i].seccion || '');
          if (/^1\.?$/.test(n) || /para qu[eé] se utiliza/i.test(t)) { s1 = list[i]; break; }
        }
        if (!s1) return '';
        return getJSON(CIMA + 'docSegmentado/contenido/2?nregistro=' + encodeURIComponent(nreg) +
                       '&seccion=' + encodeURIComponent(s1.seccion)).then(function (c) {
          var o = Array.isArray(c) ? c[0] : c;
          var html = o && (o.contenido || o.content || o.texto);
          return html ? core.describe(core.htmlToText(html)) : '';
        });
      }).catch(function () { return ''; });
    }

    function fromCIMA(m, cn6) {
      return cimaDetail(m.nregistro).then(function (d) {
        d = d || m;
        var atcs = d.atcs || [], code = '';
        for (var i = 0; i < atcs.length; i++) if (String(atcs[i].codigo || '').length > code.length) code = atcs[i].codigo;
        return prospectoUso(m.nregistro).then(function (uso) {
          return {
            source: 'CIMA (AEMPS)',
            name: core.clip(core.nice(m.nombre || d.nombre), 60),
            cat: core.catFromATC(code),
            desc: uso || core.fallbackDesc(d),
            nreg: String(m.nregistro),
            cn: cn6 || null
          };
        });
      });
    }

    function fdaByNDC(p) {
      if (!p.ndcs || !p.ndcs.length) return Promise.resolve(null);
      var q = p.ndcs.map(function (n) { return 'packaging.package_ndc:' + encodeURIComponent('"' + n + '"'); }).join('+OR+');
      return getJSON(FDA + '?search=' + q + '&limit=1').then(function (j) {
        var r = j && j.results && j.results[0];
        if (!r) return null;
        var cls = (r.pharm_class && r.pharm_class[0]) ? String(r.pharm_class[0]).replace(/\s*\[.*?\]\s*$/, '') : '';
        var generic = r.generic_name ? core.nice(r.generic_name) : '';
        return {
          source: 'openFDA (EE. UU.)',
          name: core.clip(core.nice(r.brand_name || r.generic_name || ''), 60),
          cat: 'otros',
          desc: core.clip([generic, cls].filter(Boolean).join('. '), 140),
          nreg: null,
          cn: null
        };
      });
    }

    /* Busca por código. Devuelve {hit, errors}: hit=null si ninguna fuente lo conoce. */
    function resolve(p) {
      var errors = [];
      function guard(fn) { return fn().catch(function (e) { errors.push(String(e && e.message || e)); return null; }); }
      var chain = Promise.resolve(null);
      if (p.cn6) chain = guard(function () {
        return cimaByCN(p).then(function (m) { return m ? fromCIMA(m, p.cn6) : null; });
      });
      return chain.then(function (hit) {
        if (hit || !(p.ndcs && p.ndcs.length)) return hit;
        return guard(function () { return fdaByNDC(p); });
      }).then(function (hit) { return { hit: hit, errors: errors }; });
    }

    /* Sugerencias al escribir: nombre comercial y, si faltan, principio activo. */
    function searchName(q) {
      q = String(q || '').trim();
      var key = q.toLowerCase();
      if (cache[key]) return Promise.resolve(cache[key]);
      function pick(j) {
        return ((j && j.resultados) || []).map(function (r) { return { nregistro: String(r.nregistro), nombre: r.nombre }; });
      }
      return getJSON(CIMA + 'medicamentos?nombre=' + encodeURIComponent(q)).then(function (j) {
        var a = pick(j);
        if (a.length >= 4) return a;
        return getJSON(CIMA + 'medicamentos?practiv1=' + encodeURIComponent(q)).then(function (j2) {
          return a.concat(pick(j2));
        }).catch(function () { return a; });
      }).then(function (all) {
        var seen = {}, out = [];
        all.forEach(function (r) { if (!seen[r.nregistro]) { seen[r.nregistro] = 1; out.push(r); } });
        cache[key] = out.slice(0, 6);
        return cache[key];
      });
    }

    return { resolve: resolve, searchName: searchName, fromNregistro: function (m) { return fromCIMA(m, null); } };
  }

  root.BotiquinSources = { make: make };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.BotiquinSources;
})(typeof window !== 'undefined' ? window : globalThis);
