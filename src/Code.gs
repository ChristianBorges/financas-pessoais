/**
 * Finanças Pessoais — backend (Google Apps Script)
 * Guarda tudo em abas com prefixo FIN_ na planilha abaixo.
 * Não altera nenhuma aba que já exista na planilha.
 */

const PREFIX = 'FIN_';

// Quem pode usar o sistema: quem tiver acesso de EDITOR à planilha.
// Para liberar alguém, compartilhe a planilha com o e-mail da pessoa (Editor).

// Estrutura das abas. A ordem das colunas é a ordem gravada na planilha.
// Colunas novas podem ser adicionadas no final: o setup acrescenta sem apagar dados.
const SCHEMA = {
  CentrosCusto: ['id', 'nome', 'tipo', 'paiId', 'ativo', 'obs'],
  Categorias: ['id', 'nome', 'tipo', 'cor', 'ativo'],
  Contas: ['id', 'nome', 'tipo', 'diaFechamento', 'diaVencimento', 'limite', 'ativo', 'obs'],
  Lancamentos: ['id', 'data', 'competencia', 'tipo', 'descricao', 'valor', 'categoriaId', 'centroCustoId',
    'contaId', 'faturaRef', 'parcelaAtual', 'parcelaTotal', 'grupoParcela', 'status', 'origem', 'refId',
    'obs', 'criadoEm', 'criadoPor', 'alteradoPor'],
  Ativos: ['id', 'nome', 'tipo', 'centroCustoId', 'local', 'dataAquisicao', 'valorInvestido', 'valorAtual',
    'dataAvaliacao', 'ativo', 'obs'],
  Rendimentos: ['id', 'ativoId', 'mes', 'saldo', 'aporte', 'resgate', 'rendimento', 'obs'],
  Dividas: ['id', 'nome', 'credor', 'centroCustoId', 'ativoId', 'valorFinanciado', 'taxaMensal', 'nParcelas',
    'sistema', 'dataPrimeira', 'contaId', 'status', 'obs'],
  DividaParcelas: ['id', 'dividaId', 'numero', 'vencimento', 'valorParcela', 'amortizacao', 'juros', 'outros',
    'saldoDevedor', 'status', 'dataPagamento', 'valorPago', 'amortizacaoExtra', 'obs'],
  Acordos: ['id', 'pessoa', 'direcao', 'descricao', 'valorTotal', 'nParcelas', 'dataPrimeira', 'periodicidade',
    'jurosAcordoMes', 'multaPct', 'jurosMoraMes', 'correcao', 'centroCustoId', 'status', 'obs'],
  AcordoParcelas: ['id', 'acordoId', 'numero', 'vencimento', 'valor', 'status', 'dataPagamento', 'valorPago', 'obs']
};

const NUMERIC = ['valor', 'parcelaAtual', 'parcelaTotal', 'valorInvestido', 'valorAtual', 'saldo', 'aporte',
  'resgate', 'rendimento', 'valorFinanciado', 'taxaMensal', 'nParcelas', 'numero', 'valorParcela',
  'amortizacao', 'juros', 'outros', 'saldoDevedor', 'valorPago', 'amortizacaoExtra', 'valorTotal',
  'jurosAcordoMes', 'multaPct', 'jurosMoraMes', 'diaFechamento', 'diaVencimento', 'limite'];

// ---------------------------------------------------------------- Web app

function doGet() {
  try {
    ss_().getName(); // falha se a pessoa não tiver acesso à planilha
  } catch (e) {
    return HtmlService.createHtmlOutput(
      '<div style="font-family:-apple-system,Segoe UI,sans-serif;max-width:480px;margin:15vh auto;text-align:center;color:#333">' +
      '<h2>Sem acesso</h2><p>A conta <b>' + (usuario_() || 'atual') + '</b> não tem acesso à planilha de finanças.</p>' +
      '<p style="color:#888">Peça para o dono compartilhar a planilha com este e-mail como Editor.</p></div>')
      .setTitle('Finanças Pessoais');
  }
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Finanças Pessoais')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setFaviconUrl('https://www.gstatic.com/images/branding/product/1x/sheets_2020q4_48dp.png');
}

// Menu dentro da planilha (só aparece se o script estiver vinculado a ela)
function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('Finanças')
      .addItem('Criar/atualizar abas FIN_', 'setup')
      .addToUi();
  } catch (e) { /* script independente: sem menu */ }
}

// ---------------------------------------------------------------- Setup

// A planilha é a que contém este script (Extensões → Apps Script).
// O ID fica guardado nas propriedades do script, não no código.
function ss_() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty('SPREADSHEET_ID');
  if (!id) {
    const active = SpreadsheetApp.getActiveSpreadsheet();
    if (!active) throw new Error('Rode a função setup uma vez pelo editor do Apps Script aberto a partir da planilha.');
    id = active.getId();
    props.setProperty('SPREADSHEET_ID', id);
  }
  return SpreadsheetApp.openById(id);
}

function usuario_() {
  try { return Session.getActiveUser().getEmail() || ''; } catch (e) { return ''; }
}

function setup() {
  const ss = ss_();
  Object.keys(SCHEMA).forEach(function (name) {
    const cols = SCHEMA[name];
    let sh = ss.getSheetByName(PREFIX + name);
    if (!sh) {
      sh = ss.insertSheet(PREFIX + name);
      sh.getRange(1, 1, 1, cols.length).setValues([cols]);
    } else {
      // acrescenta colunas que faltarem, sem mexer nas existentes
      const lastCol = Math.max(sh.getLastColumn(), 1);
      const head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
      const missing = cols.filter(function (c) { return head.indexOf(c) < 0; });
      if (missing.length) {
        const start = head.filter(String).length + 1;
        sh.getRange(1, start, 1, missing.length).setValues([missing]);
      }
    }
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, sh.getLastColumn()).setFontWeight('bold').setBackground('#f3f1ee');
  });
  seedDefaults_();
  return 'ok';
}

function seedDefaults_() {
  if (readTable_('Categorias').length === 0) {
    const desp = ['Alimentação', 'Mercado', 'Restaurantes/Delivery', 'Transporte', 'Combustível', 'Moradia',
      'Condomínio', 'Energia/Água/Gás', 'Internet/Telefone', 'Saúde', 'Educação', 'Lazer', 'Viagens',
      'Assinaturas', 'Vestuário', 'Casa/Manutenção', 'Impostos/Taxas', 'Seguros', 'Presentes', 'Pets',
      'Juros/Tarifas', 'Outros'];
    const rec = ['Salário/Pró-labore', 'Aluguel recebido', 'Rendimentos', 'Distribuição de lucros', 'Reembolsos',
      'Outras receitas'];
    const rows = desp.map(function (n) { return { nome: n, tipo: 'Despesa', ativo: true }; })
      .concat(rec.map(function (n) { return { nome: n, tipo: 'Receita', ativo: true }; }));
    saveMany_('Categorias', rows);
  }
  if (readTable_('Contas').length === 0) {
    saveMany_('Contas', ['Santander', 'Bradesco', 'Nubank'].map(function (b) {
      return { nome: 'Cartão ' + b, tipo: 'Cartão de crédito', ativo: true, obs: 'preencher dia de fechamento e vencimento' };
    }));
  }
  if (readTable_('CentrosCusto').length === 0) {
    saveMany_('CentrosCusto', [
      { nome: 'Pessoal', tipo: 'Pessoal', ativo: true },
      { nome: 'Casa', tipo: 'Imóvel', ativo: true },
      { nome: 'Carro', tipo: 'Veículo', ativo: true },
      { nome: 'Investimentos', tipo: 'Investimento', ativo: true }
    ]);
  }
}

// ---------------------------------------------------------------- Leitura/gravação

function sheet_(name) {
  if (!SCHEMA[name]) throw new Error('Tabela desconhecida: ' + name);
  let sh = ss_().getSheetByName(PREFIX + name);
  if (!sh) { setup(); sh = ss_().getSheetByName(PREFIX + name); }
  return sh;
}

function headers_(sh) {
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
}

function toCell_(key, v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'boolean') return v;
  if (NUMERIC.indexOf(key) >= 0) {
    if (v === '') return '';
    const n = Number(v);
    return isNaN(n) ? '' : n;
  }
  return String(v);
}

function fromCell_(key, v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, Session.getScriptTimeZone(), key === 'competencia' || key === 'faturaRef' || key === 'mes' ? 'yyyy-MM' : 'yyyy-MM-dd');
  }
  return v;
}

function readTable_(name) {
  const sh = sheet_(name);
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return [];
  const head = headers_(sh);
  const values = sh.getRange(2, 1, lastRow - 1, head.length).getValues();
  const out = [];
  values.forEach(function (row) {
    if (row[0] === '' || row[0] === null) return;
    const o = {};
    head.forEach(function (h, i) { if (h) o[h] = fromCell_(h, row[i]); });
    out.push(o);
  });
  return out;
}

function newId_() {
  return Utilities.getUuid().replace(/-/g, '').slice(0, 12);
}

function saveMany_(name, objs) {
  const sh = sheet_(name);
  const head = headers_(sh);
  const lastRow = sh.getLastRow();
  const ids = lastRow >= 2 ? sh.getRange(2, 1, lastRow - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  const appends = [];
  const now = new Date().toISOString();
  const user = usuario_();
  const saved = [];
  objs.forEach(function (obj) {
    obj = Object.assign({}, obj);
    if (!obj.id) obj.id = newId_();
    const idx = ids.indexOf(String(obj.id));
    if (idx < 0 && head.indexOf('criadoEm') >= 0 && !obj.criadoEm) obj.criadoEm = now;
    if (idx < 0 && head.indexOf('criadoPor') >= 0) obj.criadoPor = user;
    if (idx >= 0 && head.indexOf('alteradoPor') >= 0) obj.alteradoPor = user;
    if (idx >= 0) {
      const rowNum = idx + 2;
      const current = sh.getRange(rowNum, 1, 1, head.length).getValues()[0];
      const row = head.map(function (h, i) { return obj.hasOwnProperty(h) ? toCell_(h, obj[h]) : current[i]; });
      sh.getRange(rowNum, 1, 1, head.length).setValues([row]);
    } else {
      appends.push(head.map(function (h) { return toCell_(h, obj[h]); }));
      ids.push(String(obj.id));
    }
    saved.push(obj);
  });
  if (appends.length) {
    sh.getRange(sh.getLastRow() + 1, 1, appends.length, head.length).setValues(appends);
  }
  return saved;
}

function deleteMany_(name, idList) {
  const sh = sheet_(name);
  const lastRow = sh.getLastRow();
  if (lastRow < 2) return 0;
  const ids = sh.getRange(2, 1, lastRow - 1, 1).getValues().map(function (r) { return String(r[0]); });
  const set = {};
  idList.forEach(function (id) { set[String(id)] = true; });
  let n = 0;
  for (let i = ids.length - 1; i >= 0; i--) {
    if (set[ids[i]]) { sh.deleteRow(i + 2); n++; }
  }
  return n;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// ---------------------------------------------------------------- API chamada pela interface

function api_getAll() {
  const out = {};
  Object.keys(SCHEMA).forEach(function (name) { out[name] = readTable_(name); });
  out._meta = { planilha: ss_().getUrl(), hoje: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'), usuario: usuario_() };
  return JSON.stringify(out);
}

/**
 * Executa um lote de operações de uma vez:
 * ops = [{ table, save: [obj...] }, { table, del: [id...] }]
 */
function api_batch(opsJson) {
  const ops = JSON.parse(opsJson);
  return withLock_(function () {
    const result = [];
    ops.forEach(function (op) {
      if (op.save && op.save.length) result.push({ table: op.table, saved: saveMany_(op.table, op.save) });
      if (op.del && op.del.length) result.push({ table: op.table, deleted: deleteMany_(op.table, op.del) });
    });
    return JSON.stringify(result);
  });
}
