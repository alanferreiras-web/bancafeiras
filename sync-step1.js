(function(){
'use strict';

var SALES_KEY='banca_vendas';
var PRODUCTS_KEY='banca_produtos';
var CATS_KEY='banca_cats';
var STOCK_KEY='banca_escritorio_estoque_v1';
var QUEUE_KEY='banca_sync_queue_v1';
var COUNTER_KEY='banca_counter';
var API_URL_KEY='banca_sheets_api_url';
var API_TOKEN_KEY='banca_sheets_api_token';

function json(v,f){try{return JSON.parse(v||'')}catch(e){return f}}
function save(key,value){localStorage.setItem(key,JSON.stringify(value))}
function norm(v){return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ')}
function slug(v){v=norm(v||'banca').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');return v||'banca'}
function num(v){var s=String(v==null?'':v).replace(/R\$/gi,'').replace(/\s/g,'');if(s.indexOf('.')>-1&&s.indexOf(',')>-1)s=s.lastIndexOf(',')>s.lastIndexOf('.')?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'');else if(s.indexOf(',')>-1)s=s.replace(/\./g,'').replace(',','.');var n=parseFloat(s);return isFinite(n)?n:0}
function brDateToISO(v){var m=String(v||'').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);return m?m[3]+'-'+String(m[2]).padStart(2,'0')+'-'+String(m[1]).padStart(2,'0'):new Date().toISOString().slice(0,10)}
function idFor(v,i){var n=parseInt(v.num,10);if(!n)n=i+1;return 'banca-'+slug(v.feira||localStorage.getItem('banca_feira_atual')||'banca')+'-'+brDateToISO(v.data)+'-'+String(n).padStart(4,'0')}
function latestSales(){return json(localStorage.getItem(SALES_KEY),[])}
function getQueue(){return json(localStorage.getItem(QUEUE_KEY),[])}
function saveQueue(q){save(QUEUE_KEY,q)}
function queueSale(id,at){var q=getQueue(),found=false;for(var i=0;i<q.length;i++){if(q[i].id_venda===id){q[i].acao='upsert';q[i].updated_at=at;found=true}}if(!found)q.push({id_venda:id,acao:'upsert',updated_at:at});saveQueue(q)}
function fieldKey(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function getField(row,names){
  for(var i=0;i<names.length;i++){if(row[names[i]]!==undefined&&row[names[i]]!==null&&row[names[i]]!=='')return row[names[i]]}
  var wanted={};
  names.forEach(function(name){wanted[fieldKey(name)]=true});
  for(var key in row){if(wanted[fieldKey(key)]&&row[key]!==undefined&&row[key]!==null&&row[key]!=='')return row[key]}
  return '';
}
function apiConfig(){return {url:String(localStorage.getItem(API_URL_KEY)||'').trim(),token:String(localStorage.getItem(API_TOKEN_KEY)||'').trim()}}
function apiUrl(action){var cfg=apiConfig();if(!cfg.url||!cfg.token)return '';return cfg.url+(cfg.url.indexOf('?')>-1?'&':'?')+'action='+encodeURIComponent(action)+'&token='+encodeURIComponent(cfg.token)}

function configureApi(){
  var current=apiConfig();
  var url=prompt('Cole a URL /exec do Apps Script:',current.url);
  if(url===null)return false;
  url=String(url||'').trim();
  var token=prompt('Cole o token BANCA_API_TOKEN:',current.token);
  if(token===null)return false;
  token=String(token||'').trim();
  if(!url||!token){alert('URL e token sao obrigatorios para conectar com o Sheets.');return false}
  localStorage.setItem(API_URL_KEY,url);
  localStorage.setItem(API_TOKEN_KEY,token);
  renderStatus();
  alert('Conexao salva neste navegador.');
  return true;
}

function ensureConfig(){
  var cfg=apiConfig();
  if(cfg.url&&cfg.token)return true;
  return configureApi();
}

function migrate(){
  var list=latestSales(),changed=false;
  for(var i=0;i<list.length;i++){
    var v=list[i];
    if(!v.id_venda){v.id_venda=idFor(v,i);v.id=v.id_venda;v.origem=v.origem||'historico';v.syncStatus='importada';v.updatedAt=v.updatedAt||new Date().toISOString();changed=true}
  }
  if(changed)save(SALES_KEY,list);
}

function newSalesToQueue(){
  var sales=latestSales(),q=getQueue(),known={};
  for(var i=0;i<q.length;i++)known[q[i].id_venda]=true;
  for(var j=0;j<sales.length;j++){
    var v=sales[j];
    if(v.syncStatus==='pendente'&&v.id_venda&&!known[v.id_venda])queueSale(v.id_venda,v.updatedAt||new Date().toISOString());
  }
}

function afterSale(){
  setTimeout(function(){
    var sales=latestSales();
    for(var i=0;i<sales.length;i++){
      var v=sales[i];
      if(!v.id_venda){v.id_venda=idFor(v,i);v.id=v.id_venda;v.origem='caixa';v.syncStatus='pendente';v.updatedAt=new Date().toISOString();save(SALES_KEY,sales);queueSale(v.id_venda,v.updatedAt);break}
    }
    newSalesToQueue();
    renderStatus();
  },0);
}

function productNameFromRow(row){
  return String(getField(row,['produto','Produto','PRODUTO','nome','Nome','NOME','item','Item','ITEM','item nome','ITEM / NOME','ITEM/NOME','Item / Nome','Item/Nome'])||'').trim();
}

function codeFromRow(row){
  return String(getField(row,['codigo','Código','CODIGO','código','code','Code','CODE','caixa','Caixa','CAIXA'])||'').trim().toUpperCase();
}

function boolFromStockFlag(value){
  return /^(sim|true|1|ok|x)$/i.test(String(value||'').trim());
}

function rowsToCatalog(rows,stockRows){
  var cats=[],catByName={},products=[];
  var productByName={},productByCode={};
  function ensureCat(name){
    var catName=String(name||'Sem categoria').trim()||'Sem categoria';
    var key=norm(catName);
    if(!catByName[key]){
      var id='cat-'+(cats.length+1);
      catByName[key]=id;
      cats.push({id:id,nome:catName.toUpperCase(),cor:['#7F77DD','#D4537E','#1D9E75','#EF9F27','#888780','#639922'][cats.length%6]});
    }
    return catByName[key];
  }
  function addProduct(row,index,prefix){
    var nome=productNameFromRow(row);
    if(!nome)return;
    var key=norm(nome);
    var code=codeFromRow(row);
    var catId=ensureCat(getField(row,['categoria','Categoria','CATEGORIA']));
    var price=num(getField(row,['preço','preco','Preço','PRECO','venda','Venda','VENDA','preço_venda','preco_venda','preco venda','PREÇO VENDA']));
    var existing=(code&&productByCode[code])||productByName[key];
    if(existing){
      if(price&&(prefix==='stock'||!existing.preco))existing.preco=price;
      if(catId&&!existing.cat)existing.cat=catId;
      if(code){
        existing.codigo=code;
        if(!existing.id||/^sheet-\d+$/i.test(String(existing.id)))existing.id=code;
        productByCode[code]=existing;
      }
      return;
    }
    var product={id:code||String(getField(row,['id_produto','id produto','ID_PRODUTO','id','ID'])||(prefix+'-'+(index+1))),codigo:code,nome:nome,preco:price,cat:catId};
    productByName[key]=product;
    if(code)productByCode[code]=product;
    products.push(product);
  }
  rows.forEach(function(row,index){
    addProduct(row,index,'sheet');
  });
  (stockRows||[]).forEach(function(row,index){
    addProduct(row,index,'stock');
  });
  return {cats:cats,products:products};
}

function rowsToSales(rows){
  var grouped={},order=[];
  rows.forEach(function(row,index){
    var id=String(getField(row,['id_venda','ID_VENDA'])||'').trim();
    var produto=String(getField(row,['produto','Produto','PRODUTO'])||'').trim();
    if(!produto)return;
    if(!id)id=idFor({feira:getField(row,['feira','Feira','FEIRA']),data:getField(row,['data','Data','DATA']),num:getField(row,['número_venda','numero_venda','venda','Venda'])},index);
    if(!grouped[id]){
      grouped[id]={id:id,id_venda:id,origem:String(getField(row,['origem','Origem'])||'sheets'),data:String(getField(row,['data','Data','DATA'])||''),hora:String(getField(row,['hora','Hora','HORA'])||''),feira:String(getField(row,['feira','Feira','FEIRA'])||''),num:getField(row,['número_venda','numero_venda','venda','Venda'])||order.length+1,itens:[],total:0,subtotalOriginal:0,valorBrindes:num(getField(row,['valor_brindes','valorBrindes'])),ajusteTotal:num(getField(row,['ajuste_total','ajusteTotal'])),syncStatus:'importada',updatedAt:String(getField(row,['atualizado_em','updatedAt'])||new Date().toISOString())};
      order.push(id);
    }
    var brinde=/^(sim|true|1)$/i.test(String(getField(row,['brinde','Brinde','BRINDE'])||''));
    var qty=num(getField(row,['quantidade','Quantidade','QUANTIDADE','qtd','QTD']))||1;
    var preco=num(getField(row,['preço_unitário','preco_unitario','Preço Unitário','PRECO_UNITARIO','preco','PRECO']));
    grouped[id].itens.push({nome:produto,qty:qty,preco:preco,brinde:brinde});
    grouped[id].subtotalOriginal+=brinde?0:qty*preco;
    var total=num(getField(row,['total_final','total','Total','TOTAL']));
    if(total)grouped[id].total=total;
  });
  var sales=order.map(function(id){var sale=grouped[id];if(!sale.total)sale.total=sale.subtotalOriginal+sale.ajusteTotal;return sale});
  var max=0;sales.forEach(function(sale){max=Math.max(max,parseInt(sale.num,10)||0)});
  if(max)localStorage.setItem(COUNTER_KEY,String(max));
  return sales;
}

function rowsToStock(rows,products){
  var byName={},byCode={};
  products.forEach(function(product){byName[norm(product.nome)]=product;if(product.codigo)byCode[String(product.codigo).toUpperCase()]=product});
  return rows.map(function(row,index){
    var nome=productNameFromRow(row);
    var code=codeFromRow(row);
    var product=(code&&byCode[code])||byName[norm(nome)]||products[index]||{};
    var qtd=num(getField(row,['QTD','qtd']));
    var custo=num(getField(row,['CUSTO','custo']));
    var venda=num(getField(row,['VENDA','venda']));
    return {
      rowId:'stock-'+String(product.id||code||index+1),
      productId:product.id||code||('sheet-'+(index+1)),
      codigo:code||String(product.codigo||''),
      nome:nome||String(product.nome||''),
      estoque:boolFromStockFlag(getField(row,['ESTOQUE','estoque'])),
      pronto:boolFromStockFlag(getField(row,['PRONTO','pronto'])),
      qtd:qtd,
      custo:custo,
      venda:venda,
      markup:num(getField(row,['MARK-UP','MARK UP','MARKUP','mark-up','mark up','markup'])),
      invest:num(getField(row,['INVEST','invest'])),
      bruto:num(getField(row,['VENDA TOTAL','venda total','BRUTO','bruto']))
    };
  }).filter(function(row){return row.productId&&(row.qtd||row.custo||row.codigo||row.estoque||row.pronto)});
}

async function importBase(){
  if(!ensureConfig())return;
  var url=apiUrl('base');
  if(!url)return;
  setBusy('Importando base do Sheets...');
  try{
    var response=await fetch(url,{method:'GET'});
    var data=await response.json();
    if(!data.ok)throw new Error(data.error||'Resposta invalida do Sheets.');
    var catalog=rowsToCatalog(data.catalogo||[],data.estoque||[]);
    var sales=rowsToSales(data.vendas||[]);
    var stock=rowsToStock(data.estoque||[],catalog.products);
    save(CATS_KEY,catalog.cats);
    save(PRODUCTS_KEY,catalog.products);
    save(SALES_KEY,sales);
    save(STOCK_KEY,stock);
    saveQueue([]);
    alert('Base importada: '+catalog.products.length+' produtos, '+catalog.cats.length+' categorias, '+stock.length+' linhas de estoque e '+sales.length+' vendas.');
    location.reload();
  }catch(err){
    console.error(err);
    alert('Nao consegui importar a base. Confira URL /exec, token e permissao do Apps Script.\n\n'+(err&&err.message?err.message:err));
  }finally{setBusy('')}
}

async function syncSales(){
  newSalesToQueue();
  if(!ensureConfig())return;
  var queue=getQueue();
  if(!queue.length){alert('Nenhuma venda pendente para sincronizar.');return}
  var byId={},sales=latestSales();
  sales.forEach(function(sale){if(sale.id_venda)byId[sale.id_venda]=sale});
  var payload=queue.map(function(item){return byId[item.id_venda]}).filter(Boolean);
  if(!payload.length){saveQueue([]);renderStatus();alert('Fila limpa. Nenhuma venda pendente encontrada.');return}
  setBusy('Sincronizando vendas...');
  try{
    var cfg=apiConfig();
    var response=await fetch(cfg.url,{method:'POST',body:JSON.stringify({token:cfg.token,action:'upsertVendas',vendas:payload})});
    var data=await response.json();
    if(!data.ok)throw new Error(data.error||'Resposta invalida do Sheets.');
    var sent={};payload.forEach(function(sale){sent[sale.id_venda]=true;sale.syncStatus='sincronizada';sale.updatedAt=sale.updatedAt||new Date().toISOString()});
    save(SALES_KEY,sales);
    saveQueue(getQueue().filter(function(item){return !sent[item.id_venda]}));
    renderStatus();
    alert('Vendas sincronizadas: '+payload.length+'.');
  }catch(err){
    console.error(err);
    alert('Nao consegui sincronizar. Confira URL /exec, token e permissao do Apps Script.\n\n'+(err&&err.message?err.message:err));
  }finally{setBusy('')}
}

function setBusy(text){
  var box=document.getElementById('banca-sync-copy');
  if(box&&text)box.textContent=text;
  if(!text)renderStatus();
}

function renderStatus(){
  var old=document.getElementById('banca-sync-card');
  if(!old)return;
  var count=getQueue().length,cfg=apiConfig();
  old.innerHTML='<div class="banca-sync-label">'+(count?(count+' '+(count===1?'VENDA PENDENTE':'VENDAS PENDENTES')):'BASE LOCAL')+'</div><div class="banca-sync-copy" id="banca-sync-copy">'+(cfg.url?'Sheets configurado neste navegador.':'Configure o Sheets para importar a base ou sincronizar vendas.')+'</div><div class="banca-sync-actions"><button onclick="bancaSyncSales()">SINCRONIZAR VENDAS</button><button onclick="bancaImportBase()">IMPORTAR BASE</button><button onclick="bancaConfigureSheets()">RECONFIGURAR SHEETS</button></div>';
}

function mount(){
  var actions=document.querySelector('#screen-resumo .summary-actions');
  if(actions&&!document.getElementById('banca-sync-card')){
    var box=document.createElement('div');
    box.id='banca-sync-card';
    box.style.cssText='margin:14px 0 22px;padding:13px 14px;border:1px solid #d8d7d2;border-radius:12px;background:#fffdfa';
    actions.parentNode.insertBefore(box,actions.nextSibling);
    var style=document.createElement('style');
    style.textContent='.banca-sync-label{font-family:"Press Start 2P",monospace;font-size:8px;line-height:1.45}.banca-sync-copy{margin-top:8px;font-size:12px;line-height:1.35;color:#666}.banca-sync-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.banca-sync-actions button{border:1px solid #bbb7ad;background:#eeece5;border-radius:8px;padding:9px 10px;font-size:10px;font-weight:700;cursor:pointer}.banca-sync-actions button:first-child{background:#1a1a1a;color:#fffdfa;border-color:#1a1a1a}';
    document.head.appendChild(style);
  }
  renderStatus();
}

window.bancaSyncSales=syncSales;
window.bancaImportBase=importBase;
window.bancaConfigureSheets=configureApi;
window.bancaSyncInfo=syncSales;
window.baixarRelatorioCSV=window.baixarRelatorioCSV||function(){};

migrate();
newSalesToQueue();
var oldConfirm=window.confirmarVenda;if(oldConfirm)window.confirmarVenda=function(){var r=oldConfirm.apply(this,arguments);afterSale();return r};
var oldSummary=window.renderSummary;if(oldSummary)window.renderSummary=function(){var r=oldSummary.apply(this,arguments);mount();return r};
var oldShow=window.showScreen;if(oldShow)window.showScreen=function(){var r=oldShow.apply(this,arguments);if(arguments[0]==='resumo')setTimeout(mount,0);return r};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();
