/**
 * BANCA — ponte explícita entre a PWA e a planilha oficial.
 *
 * Publicação: Web app, executar como você, acesso: qualquer pessoa com o link.
 * Segurança: defina Script Property BANCA_API_TOKEN antes de publicar.
 */

var CONFIG = {
  SPREADSHEET_ID: '11E8uSSwMATe3C3UYXoSpEsEPbvM0yZkHOlQeqc90U_M',
  CATALOG_SHEET: 'CATÁLOGO',
  STOCK_SHEET: 'ESTOQUE',
  SALES_SHEET: 'VENDAS',
  TOKEN_PROPERTY: 'BANCA_API_TOKEN'
};

function doGet(e) {
  try {
    var params = (e && e.parameter) || {};
    assertToken_(params.token || '');
    var action = params.action || 'base';

    if (action === 'health') {
      return json_({ ok: true, service: 'banca-sheets-bridge', now: new Date().toISOString() });
    }
    if (action === 'base') {
      return json_(getBase_());
    }
    if (action === 'vendas') {
      return json_({ ok: true, vendas: getRowsAsObjects_(getSheet_(CONFIG.SALES_SHEET)) });
    }
    return json_({ ok: false, error: 'Ação GET inválida.' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  try {
    var body = parseBody_(e);
    assertToken_(body.token || '');
    var action = body.action || '';

    if (action === 'upsertVendas') {
      var result = upsertVendas_(body.vendas || []);
      return json_({ ok: true, result: result, baseUpdatedAt: new Date().toISOString() });
    }
    if (action === 'base') {
      return json_(getBase_());
    }
    return json_({ ok: false, error: 'Ação POST inválida.' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

function getBase_() {
  return {
    ok: true,
    catalogo: getRowsAsObjects_(getSheet_(CONFIG.CATALOG_SHEET)),
    estoque: getRowsAsObjects_(getSheet_(CONFIG.STOCK_SHEET)),
    vendas: getRowsAsObjects_(getSheet_(CONFIG.SALES_SHEET)),
    updatedAt: new Date().toISOString()
  };
}

/**
 * Recebe vendas agrupadas no formato da PWA:
 * { id_venda, origem, data, hora, feira, num, itens[], total,
 *   ajusteTotal, valorBrindes, updatedAt }
 *
 * Regra: cada id_venda substitui integralmente suas linhas anteriores.
 */
function upsertVendas_(vendas) {
  if (!Array.isArray(vendas)) throw new Error('vendas precisa ser uma lista.');

  var normalized = [];
  var ids = {};
  for (var i = 0; i < vendas.length; i++) {
    var sale = normalizeSale_(vendas[i]);
    if (!sale.id_venda) throw new Error('Toda venda precisa de id_venda.');
    if (ids[sale.id_venda]) throw new Error('id_venda repetido no mesmo envio: ' + sale.id_venda);
    ids[sale.id_venda] = true;
    normalized.push(sale);
  }
  if (!normalized.length) return { received: 0, replaced: 0, appendedRows: 0 };

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sheet = getSheet_(CONFIG.SALES_SHEET);
    ensureSalesHeaders_(sheet);
    var values = sheet.getDataRange().getValues();
    var headers = values[0];
    var idColumn = headers.indexOf('id_venda');
    if (idColumn < 0) throw new Error('A aba VENDAS não tem a coluna id_venda.');

    var rowsToDelete = [];
    for (var r = 1; r < values.length; r++) {
      if (ids[String(values[r][idColumn] || '')]) rowsToDelete.push(r + 1);
    }
    rowsToDelete.sort(function(a, b) { return b - a; });
    for (var d = 0; d < rowsToDelete.length; d++) sheet.deleteRow(rowsToDelete[d]);

    var catalogIndex = getCatalogIndex_();
    var newRows = [];
    for (var s = 0; s < normalized.length; s++) {
      var sale = normalized[s];
      for (var it = 0; it < sale.itens.length; it++) {
        var item = sale.itens[it];
        var meta = catalogIndex[normalizeKey_(item.nome)] || {};
        newRows.push([
          sale.id_venda,
          sale.origem,
          sale.data,
          sale.hora,
          sale.feira,
          sale.num,
          item.nome,
          item.categoria || meta.categoria || '',
          item.colecao || item['coleção'] || meta['coleção'] || '',
          number_(item.qty),
          number_(item.preco),
          item.brinde ? 0 : number_(item.qty) * number_(item.preco),
          item.brinde ? 'SIM' : 'NÃO',
          number_(sale.ajusteTotal),
          number_(sale.valorBrindes),
          number_(sale.total),
          sale.updatedAt
        ]);
      }
    }
    if (newRows.length) {
      sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length, headers.length).setValues(newRows);
    }
    return { received: normalized.length, replaced: rowsToDelete.length, appendedRows: newRows.length };
  } finally {
    lock.releaseLock();
  }
}

function normalizeSale_(sale) {
  sale = sale || {};
  var items = Array.isArray(sale.itens) ? sale.itens : [];
  if (!items.length) throw new Error('A venda ' + (sale.id_venda || '') + ' não tem itens.');
  return {
    id_venda: String(sale.id_venda || '').trim(),
    origem: String(sale.origem || 'caixa'),
    data: String(sale.data || ''),
    hora: String(sale.hora || ''),
    feira: String(sale.feira || ''),
    num: sale.num || sale['número_venda'] || '',
    itens: items,
    total: number_(sale.total),
    ajusteTotal: number_(sale.ajusteTotal || sale.ajuste_total),
    valorBrindes: number_(sale.valorBrindes || sale.valor_brindes),
    updatedAt: String(sale.updatedAt || sale.atualizado_em || new Date().toISOString())
  };
}

function getCatalogIndex_() {
  var rows = getRowsAsObjects_(getSheet_(CONFIG.CATALOG_SHEET));
  var index = {};
  for (var i = 0; i < rows.length; i++) {
    index[normalizeKey_(rows[i].produto)] = rows[i];
  }
  return index;
}

function ensureSalesHeaders_(sheet) {
  var required = ['id_venda','origem','data','hora','feira','número_venda','produto','categoria','coleção','quantidade','preço_unitário','subtotal','brinde','ajuste_total','valor_brindes','total_final','atualizado_em'];
  var existing = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), required.length)).getValues()[0];
  var changed = false;
  for (var i = 0; i < required.length; i++) {
    if (existing[i] !== required[i]) {
      existing[i] = required[i];
      changed = true;
    }
  }
  if (changed) sheet.getRange(1, 1, 1, required.length).setValues([existing.slice(0, required.length)]);
}

function getRowsAsObjects_(sheet) {
  var data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  var headers = data[0].map(function(v) { return String(v || '').trim(); });
  var out = [];
  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var hasValue = row.some(function(v) { return v !== '' && v !== null; });
    if (!hasValue) continue;
    var obj = {};
    for (var c = 0; c < headers.length; c++) obj[headers[c]] = row[c];
    out.push(obj);
  }
  return out;
}

function getSheet_(name) {
  var sheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID).getSheetByName(name);
  if (!sheet) throw new Error('Aba não encontrada: ' + name);
  return sheet;
}

function parseBody_(e) {
  if (!e || !e.postData || !e.postData.contents) throw new Error('Corpo JSON ausente.');
  return JSON.parse(e.postData.contents);
}

function assertToken_(token) {
  var expected = PropertiesService.getScriptProperties().getProperty(CONFIG.TOKEN_PROPERTY);
  if (!expected) throw new Error('Defina a Script Property ' + CONFIG.TOKEN_PROPERTY + ' antes de usar a API.');
  if (String(token || '') !== String(expected)) throw new Error('Token inválido.');
}

function normalizeKey_(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function number_(value) {
  var n = Number(value);
  return isFinite(n) ? n : 0;
}

function json_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

/** Rode uma vez no editor para conferir a leitura da planilha. */
function testHealth_() {
  Logger.log(JSON.stringify(getBase_()));
}
