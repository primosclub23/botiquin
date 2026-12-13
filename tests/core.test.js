/* Ejecutar: node tests/core.test.js  (sin dependencias) */
'use strict';
const assert = require('assert');
const core = require('../core.js');
const sources = require('../sources.js');
const GS = '\x1d';
let n = 0;
function t(name, fn) { try { const r = fn(); if (r && r.then) return r.then(() => ok(name), e => bad(name, e)); ok(name); } catch (e) { bad(name, e); } }
function ok(name) { n++; console.log('ok   ' + name); }
function bad(name, e) { console.log('FALLA ' + name + '\n     ' + e.message); process.exitCode = 1; }

// Códigos ficticios del ejemplo oficial de la AEMPS: PC 08470008722513 -> CN 872251.3
t('Data Matrix con GS: CN y caducidad', () => {
  const p = core.parseCode('0108470008722513' + '21' + '6874352687' + GS + '17270300' + '10' + 'L201JX32', 2026);
  assert.strictEqual(p.kind, 'gs1');
  assert.strictEqual(p.cn6, '872251');
  assert.strictEqual(p.cn7, '8722513');
  assert.strictEqual(p.exp, '2027-03-31');
  assert.strictEqual(p.lot, 'L201JX32');
});
t('Data Matrix con paréntesis', () => {
  const p = core.parseCode('(01)08470008722513(21)6874352687(10)L201JX32(17)270331');
  assert.strictEqual(p.cn6, '872251'); assert.strictEqual(p.exp, '2027-03-31');
});
t('Data Matrix sin separador GS: rescata la caducidad', () => {
  const p = core.parseCode('0108470008722513' + '21' + '6874352687' + '10' + 'L201JX32' + '17270300', 2026);
  assert.strictEqual(p.cn6, '872251'); assert.strictEqual(p.exp, '2027-03-31');
});
t('Data Matrix con prefijo de simbología ]d2', () => {
  const p = core.parseCode(']d2' + '0108470008722513' + '17270300' + '10' + 'AB1' + GS + '21' + '99', 2026);
  assert.strictEqual(p.cn6, '872251'); assert.strictEqual(p.exp, '2027-03-31'); assert.strictEqual(p.lot, 'AB1');
});
t('PC tipo GTIN con CN en (712)', () => {
  const p = core.parseCode('0108473543123678' + '21' + '687435268' + GS + '712' + '8722513' + GS + '17261100' + '10' + 'X1', 2026);
  assert.strictEqual(p.cn7, '8722513'); assert.strictEqual(p.exp, '2026-11-30');
});
t('EAN-13 de envase español', () => {
  const p = core.parseCode('8470008722513');
  assert.strictEqual(p.kind, 'ean'); assert.strictEqual(p.cn6, '872251'); assert.strictEqual(p.exp, null);
});
t('Código no español: sin CN y con NDC si es UPC americano', () => {
  const p = core.parseCode('300456789012');
  assert.strictEqual(p.cn6, null);
  assert.deepStrictEqual(p.ndcs, ['0045-6789-01', '00456-789-01', '00456-7890-1']);
});
t('Texto cualquiera no revienta', () => {
  const p = core.parseCode('hola'); assert.strictEqual(p.kind, 'text'); assert.strictEqual(p.cn6, null);
});
t('Mes 13 no es fecha', () => assert.strictEqual(core.expFrom('271301'), null));
t('Día 31 en febrero se ajusta al fin de mes', () => assert.strictEqual(core.expFrom('280231'), '2028-02-29'));
t('ATC a estante', () => {
  assert.strictEqual(core.catFromATC('N02BE01'), 'dolor');
  assert.strictEqual(core.catFromATC('A02BC01'), 'estomago');
  assert.strictEqual(core.catFromATC('R06AE07'), 'alergia');
  assert.strictEqual(core.catFromATC('D08AC02'), 'heridas');
  assert.strictEqual(core.catFromATC('J01CA04'), 'otros');
});
t('Nombre en mayúsculas de CIMA', () => assert.strictEqual(core.nice('IBUPROFENO CINFA 600 mg'), 'Ibuprofeno cinfa 600 mg'));
t('Descripción: elige la frase de uso y recorta', () => {
  const d = core.describe('1. Qué es Ibuprofeno y para qué se utiliza Ibuprofeno pertenece a un grupo de medicamentos. Se utiliza para el alivio sintomático del dolor leve o moderado, como dolor de cabeza o dental, y de la fiebre. Consulte a su médico.');
  assert.ok(/^Se utiliza para el alivio/.test(d)); assert.ok(d.length <= 140);
});

// Salidas reales de la librería ZXing al leer Data Matrix GS1 (empiezan con un GS).
[['0108470008722513216874352687\x1d10L201JX32\x1d17270331'],
 ['0108470008722513216874352687\x1d1727033110L201JX32'],
 ['01084700087225131727030010L201JX32\x1d216874352687']].forEach(([body], i) => t('ZXing real, orden ' + (i + 1), () => {
  const p = core.parseCode('\x1d' + body, 2026);
  assert.strictEqual(p.kind, 'gs1'); assert.strictEqual(p.cn6, '872251');
  assert.strictEqual(p.exp, '2027-03-31'); assert.strictEqual(p.lot, 'L201JX32');
}));

// Fuentes con fetch simulado (la red real no se prueba aquí).
function fakeFetch(routes) {
  return (url) => {
    for (const [frag, body] of routes) if (url.includes(frag)) {
      if (body instanceof Error) return Promise.reject(body);
      return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify(body)) });
    }
    return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(JSON.stringify({ resultados: [] })) });
  };
}
const cimaRoutes = [
  ['medicamentos?cn=872251', { resultados: [{ nregistro: '12345', nombre: 'IBUPROFENO TEST 600 mg COMPRIMIDOS' }] }],
  ['medicamento?nregistro=12345', { nregistro: '12345', principiosActivos: [{ nombre: 'IBUPROFENO' }], atcs: [{ codigo: 'M01AE', nombre: 'Derivados del ácido propiónico', nivel: 4 }, { codigo: 'M01A', nombre: 'Antiinflamatorios no esteroideos', nivel: 3 }, { codigo: 'M01AE01', nombre: 'Ibuprofeno', nivel: 5 }] }],
  ['docSegmentado/secciones/2', [{ seccion: '1', titulo: '1. Qué es Ibuprofeno y para qué se utiliza' }, { seccion: '2', titulo: '2. Antes de tomar' }]],
  ['docSegmentado/contenido/2', [{ seccion: '1', contenido: '<p>Ibuprofeno es un antiinflamatorio.</p><p>Se utiliza para aliviar el dolor y la fiebre.</p>' }]]
];
t('resolve: CIMA por CN completa nombre, estante y descripción', () => {
  const S = sources.make(fakeFetch(cimaRoutes), core);
  return S.resolve(core.parseCode('8470008722513')).then(r => {
    assert.ok(r.hit); assert.strictEqual(r.hit.source, 'CIMA (AEMPS)');
    assert.strictEqual(r.hit.name, 'Ibuprofeno test 600 mg comprimidos');
    assert.strictEqual(r.hit.cat, 'dolor'); assert.strictEqual(r.hit.nreg, '12345');
    assert.ok(/Se utiliza para aliviar/.test(r.hit.desc)); assert.deepStrictEqual(r.errors, []);
  });
});
t('resolve: sin descripción de prospecto usa principio activo + grupo ATC', () => {
  const routes = cimaRoutes.filter(r => !r[0].startsWith('docSegmentado'));
  const S = sources.make(fakeFetch(routes), core);
  return S.resolve(core.parseCode('8470008722513')).then(r => assert.strictEqual(r.hit.desc, 'Ibuprofeno. Antiinflamatorios no esteroideos'));
});
t('resolve: CN desconocido -> hit nulo y sin errores', () => {
  const S = sources.make(fakeFetch([]), core);
  return S.resolve(core.parseCode('8470009999991')).then(r => { assert.strictEqual(r.hit, null); assert.deepStrictEqual(r.errors, []); });
});
t('resolve: sin red -> hit nulo y error registrado', () => {
  const S = sources.make(fakeFetch([['', new TypeError('Failed to fetch')]]), core);
  return S.resolve(core.parseCode('8470008722513')).then(r => { assert.strictEqual(r.hit, null); assert.ok(r.errors.length >= 1); });
});
t('resolve: UPC americano se busca en openFDA', () => {
  const S = sources.make(fakeFetch([['api.fda.gov', { results: [{ brand_name: 'TESTPROFEN', generic_name: 'IBUPROFEN', pharm_class: ['Nonsteroidal Anti-inflammatory Drug [EPC]'] }] }]]), core);
  return S.resolve(core.parseCode('300456789012')).then(r => {
    assert.strictEqual(r.hit.source, 'openFDA (EE. UU.)'); assert.strictEqual(r.hit.name, 'Testprofen');
    assert.ok(/Nonsteroidal Anti-inflammatory Drug/.test(r.hit.desc));
  });
});
t('searchName: une nombre y principio activo sin duplicados', () => {
  const S = sources.make(fakeFetch([
    ['medicamentos?nombre=', { resultados: [{ nregistro: '1', nombre: 'A' }, { nregistro: '2', nombre: 'B' }] }],
    ['medicamentos?practiv1=', { resultados: [{ nregistro: '2', nombre: 'B' }, { nregistro: '3', nombre: 'C' }] }]]), core);
  return S.searchName('ibup').then(l => assert.deepStrictEqual(l.map(x => x.nregistro), ['1', '2', '3']));
});
t('QR del prospecto: extrae nº de registro', () => {
  const p = core.parseCode('https://cima.aemps.es/cima/dochtml/p/68331/P_68331.html');
  assert.strictEqual(p.kind, 'url'); assert.strictEqual(p.nreg, '68331');
});
setTimeout(() => console.log(process.exitCode ? '\nHay pruebas que fallan' : '\n' + n + ' pruebas correctas'), 50);
