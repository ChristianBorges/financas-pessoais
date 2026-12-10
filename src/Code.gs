/**
 * Finanças Pessoais — backend (Google Apps Script)
 * Guarda tudo em abas com prefixo FIN_ na planilha abaixo.
 * Não altera nenhuma aba que já exista na planilha.
 */

const PREFIX = 'FIN_';

// ID de cliente OAuth do Google (Google Cloud > APIs e serviços > Credenciais).
// Não é segredo: é o mesmo que o site usa para mostrar o botão "Entrar com Google".
const CLIENT_ID = '1078599081337-2h2mv47bdj2mf0jtl90mdkfgf89u8p71.apps.googleusercontent.com';

// Quem pode usar o sistema: os e-mails ativos da aba FIN_Usuarios.
// O setup cadastra o dono da planilha; os demais são liberados pela tela Cadastros > Usuários.

// Estrutura das abas. A ordem das colunas é a ordem gravada na planilha.
// Colunas novas podem ser adicionadas no final: o setup acrescenta sem apagar dados.
const SCHEMA = {
  CentrosCusto: ['id', 'nome', 'tipo', 'paiId', 'ativo', 'obs'],
  Categorias: ['id', 'nome', 'tipo', 'cor', 'ativo'],
  Contas: ['id', 'nome', 'tipo', 'diaFechamento', 'diaVencimento', 'limite', 'ativo', 'obs'],
  Lancamentos: ['id', 'data', 'competencia', 'tipo', 'descricao', 'valor', 'categoriaId', 'centroCustoId',
    'contaId', 'faturaRef', 'parcelaAtual', 'parcelaTotal', 'grupoParcela', 'status', 'origem', 'refId',
    'obs', 'criadoEm', 'criadoPor', 'alteradoPor', 'ativoId', 'aporteTipo', 'valorPrevisto'],
  Recorrentes: ['id', 'descricao', 'tipo', 'valor', 'dia', 'categoriaId', 'centroCustoId', 'contaId', 'inicio', 'fim', 'ativo', 'obs'],
  Ativos: ['id', 'nome', 'tipo', 'centroCustoId', 'local', 'dataAquisicao', 'valorInvestido', 'valorAtual',
    'dataAvaliacao', 'ativo', 'obs', 'taxaMensal', 'indice', 'indicePct', 'taxaExtraAno', 'dataVenda', 'valorVenda'],
  Indices: ['id', 'indice', 'mes', 'valor'],
  SaldosConta: ['id', 'contaId', 'data', 'saldo', 'obs'],
  Avaliacoes: ['id', 'ativoId', 'data', 'valor', 'obs'],
  Rendimentos: ['id', 'ativoId', 'mes', 'saldo', 'aporte', 'resgate', 'rendimento', 'obs'],
  Dividas: ['id', 'nome', 'credor', 'centroCustoId', 'ativoId', 'valorFinanciado', 'taxaMensal', 'nParcelas',
    'sistema', 'dataPrimeira', 'contaId', 'status', 'obs'],
  DividaParcelas: ['id', 'dividaId', 'numero', 'vencimento', 'valorParcela', 'amortizacao', 'juros', 'outros',
    'saldoDevedor', 'status', 'dataPagamento', 'valorPago', 'amortizacaoExtra', 'obs'],
  Acordos: ['id', 'pessoa', 'direcao', 'descricao', 'valorTotal', 'nParcelas', 'dataPrimeira', 'periodicidade',
    'jurosAcordoMes', 'multaPct', 'jurosMoraMes', 'correcao', 'centroCustoId', 'status', 'obs', 'ativoId'],
  AcordoParcelas: ['id', 'acordoId', 'numero', 'vencimento', 'valor', 'status', 'dataPagamento', 'valorPago', 'obs'],
  Usuarios: ['id', 'email', 'nome', 'ativo']
};

const NUMERIC = ['valor', 'parcelaAtual', 'parcelaTotal', 'valorInvestido', 'valorAtual', 'saldo', 'aporte',
  'resgate', 'rendimento', 'valorFinanciado', 'taxaMensal', 'nParcelas', 'numero', 'valorParcela',
  'amortizacao', 'juros', 'outros', 'saldoDevedor', 'valorPago', 'amortizacaoExtra', 'valorTotal',
  'jurosAcordoMes', 'multaPct', 'jurosMoraMes', 'diaFechamento', 'diaVencimento', 'limite', 'indicePct', 'taxaExtraAno', 'valorPrevisto', 'dia', 'valorVenda'];

// Índices de correção: variação % mensal, buscada no Banco Central (SGS) uma vez por dia.
const INDICES_SGS = { 'IPCA': 433, 'INPC': 188, 'IGP-M': 189, 'IGP-DI': 190, 'INCC-DI': 192, 'INCC-M': 7456, 'CDI': 4391, 'Selic': 4390 };

// ---------------------------------------------------------------- API (site no GitHub Pages)
// O site manda um POST com { acao, token, args }. O token é o login do Google da pessoa;
// a API confere o login no Google e só responde se o e-mail estiver em FIN_Usuarios.

let USUARIO_ATUAL = '';

function doGet() {
  return json_({ ok: true, dados: { servico: 'Finanças Pessoais', status: 'no ar' } });
}

function doPost(e) {
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (req.acao === 'config') return json_({ ok: true, dados: { clientId: CLIENT_ID } });
    const email = verificarLogin_(req.token);
    USUARIO_ATUAL = email;
    const args = req.args || [];
    let dados;
    if (req.acao === 'getAll') { try { atualizarIndices_(false); } catch (x) { } dados = getAll_(); }
    else if (req.acao === 'atualizarIndices') dados = atualizarIndices_(true) || readTable_('Indices');
    else if (req.acao === 'batch') dados = batch_(args[0]);
    else throw new Error('Ação desconhecida: ' + req.acao);
    return json_({ ok: true, dados: dados });
  } catch (err) {
    const auth = err && err.codigo === 'AUTH';
    return json_({ ok: false, codigo: auth ? 'AUTH' : 'ERRO', erro: String(err && err.message || err) });
  }
}

// Rode uma vez pelo editor para autorizar a conferência do login no Google.
function autorizar() {
  UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=teste', { muteHttpExceptions: true });
  return setup();
}

function atualizarIndices_(forcar) {
  const props = PropertiesService.getScriptProperties();
  const hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  if (!forcar && props.getProperty('INDICES_EM') === hoje) return null;
  const nomes = Object.keys(INDICES_SGS);
  const ini = '01/01/' + (new Date().getFullYear() - 10);
  const resps = UrlFetchApp.fetchAll(nomes.map(function (n) {
    return { url: 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.' + INDICES_SGS[n] + '/dados?formato=json&dataInicial=' + ini, muteHttpExceptions: true };
  }));
  const antigos = readTable_('Indices');
  const rows = [];
  nomes.forEach(function (n, i) {
    let ok = false;
    try {
      if (resps[i].getResponseCode() === 200) {
        JSON.parse(resps[i].getContentText()).forEach(function (p) {
          const d = String(p.data).split('/'); // dd/MM/yyyy
          const mes = d[2] + '-' + d[1];
          rows.push([n + '_' + mes, n, mes, Number(String(p.valor).replace(',', '.'))]);
        });
        ok = true;
      }
    } catch (x) { ok = false; }
    if (!ok) antigos.filter(function (r) { return r.indice === n; }).forEach(function (r) { rows.push([r.id, r.indice, r.mes, r.valor]); });
  });
  const sh = sheet_('Indices');
  const head = headers_(sh);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(head.length, 4)).clearContent();
  if (rows.length) {
    sh.getRange(2, 1, rows.length, 4).setNumberFormat('@');
    sh.getRange(2, 1, rows.length, 4).setValues(rows.map(function (r) { return [r[0], r[1], r[2], String(r[3])]; }));
  }
  props.setProperty('INDICES_EM', hoje);
  return readTable_('Indices');
}

// Rode pelo editor para buscar os índices agora e conferir.
function testarIndices() {
  const r = atualizarIndices_(true) || [];
  Logger.log(r.length + ' linhas; últimos: ' + JSON.stringify(r.slice(-8)));
  return r.length;
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function erroAuth_(msg) { const e = new Error(msg); e.codigo = 'AUTH'; return e; }

function verificarLogin_(token) {
  if (!token) throw erroAuth_('Entre com sua conta Google.');
  if (!CLIENT_ID) throw new Error('CLIENT_ID não configurado no Code.gs.');
  const cache = CacheService.getScriptCache();
  const chave = 'tk_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  let email = cache.get(chave);
  if (!email) {
    const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw erroAuth_('Sessão expirada. Entre de novo.');
    const info = JSON.parse(r.getContentText());
    if (info.aud !== CLIENT_ID) throw erroAuth_('Login de outro aplicativo.');
    if (String(info.email_verified) !== 'true') throw erroAuth_('E-mail do Google não verificado.');
    const restante = Number(info.exp) - Math.floor(Date.now() / 1000);
    if (!(restante > 0)) throw erroAuth_('Sessão expirada. Entre de novo.');
    email = String(info.email).toLowerCase();
    cache.put(chave, email, Math.max(1, Math.min(restante, 3000)));
  }
  const permitidos = readTable_('Usuarios')
    .filter(function (u) { return u.ativo !== false && String(u.ativo).toUpperCase() !== 'FALSE'; })
    .map(function (u) { return String(u.email).trim().toLowerCase(); });
  if (permitidos.indexOf(email) < 0) {
    const e = new Error('A conta ' + email + ' não tem acesso. Peça para liberar em Cadastros > Usuários.');
    e.codigo = 'SEM_ACESSO';
    throw e;
  }
  return email;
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
  if (USUARIO_ATUAL) return USUARIO_ATUAL;
  try { return Session.getEffectiveUser().getEmail() || ''; } catch (e) { return ''; }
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
  if (readTable_('Usuarios').length === 0) {
    const dono = usuario_();
    if (dono) saveMany_('Usuarios', [{ email: dono.toLowerCase(), nome: 'Dono da planilha', ativo: true }]);
  }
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

const COLS_OK_ = {};
function sheet_(name) {
  if (!SCHEMA[name]) throw new Error('Tabela desconhecida: ' + name);
  let sh = ss_().getSheetByName(PREFIX + name);
  if (!sh) { setup(); sh = ss_().getSheetByName(PREFIX + name); }
  if (!COLS_OK_[name]) {
    // acrescenta no fim as colunas novas do SCHEMA que a aba ainda não tem
    const head = headers_(sh);
    const missing = SCHEMA[name].filter(function (c) { return head.indexOf(c) < 0; });
    if (missing.length) sh.getRange(1, head.filter(String).length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    COLS_OK_[name] = true;
  }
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
    return Utilities.formatDate(v, Session.getScriptTimeZone(), key === 'competencia' || key === 'faturaRef' || key === 'mes' || key === 'inicio' || key === 'fim' ? 'yyyy-MM' : 'yyyy-MM-dd');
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

// ---------------------------------------------------------------- Dados

function getAll_() {
  const out = {};
  Object.keys(SCHEMA).forEach(function (name) { out[name] = readTable_(name); });
  out._meta = { hoje: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'), usuario: USUARIO_ATUAL };
  return out;
}

/** ops = [{ table, save: [obj...] }, { table, del: [id...] }] */
function batch_(ops) {
  return withLock_(function () {
    const result = [];
    (ops || []).forEach(function (op) {
      if (op.save && op.save.length) result.push({ table: op.table, saved: saveMany_(op.table, op.save).length });
      if (op.del && op.del.length) result.push({ table: op.table, deleted: deleteMany_(op.table, op.del) });
    });
    return result;
  });
}
