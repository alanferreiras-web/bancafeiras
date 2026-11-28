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
function save(key,value){localStorage.setItem(key,JSON.stringify(value));if(key===SALES_KEY&&window.recarregarVendas)window.recarregarVendas()}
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
  var url=prompt('Cole o endereço da planilha (termina em /exec):',current.url);
  if(url===null)return false;
  url=String(url||'').trim();
  var token=prompt('Cole a senha da planilha (BANCA_API_TOKEN):',current.token);
  if(token===null)return false;
  token=String(token||'').trim();
  if(!url||!token){alert('Preciso do endereço e da senha da planilha para conectar.');return false}
  localStorage.setItem(API_URL_KEY,url);
  localStorage.setItem(API_TOKEN_KEY,token);
  renderStatus();
  alert('Planilha conectada neste aparelho.');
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
  var sales=latestSales(),q=getQueue(),known={},added=false;
  for(var i=0;i<q.length;i++)known[q[i].id_venda]=true;
  for(var j=0;j<sales.length;j++){
    var v=sales[j];
    if(v.syncStatus==='pendente'&&v.id_venda&&!known[v.id_venda]){q.push({id_venda:v.id_venda,acao:'upsert',updated_at:v.updatedAt||new Date().toISOString()});known[v.id_venda]=true;added=true}
  }
  if(added)saveQueue(q);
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

// Coluna "ativo" do CATALOGO: vazio ou SIM = ativo; NAO/N/FALSE/0/INATIVO = fica de fora do app.
function isInativo(row){
  var v=getField(row,['ativo','Ativo','ATIVO']);
  if(v===false)return true;
  return ['nao','n','false','0','inativo'].indexOf(norm(String(v)))>-1;
}

function boolFromStockFlag(value){
  return /^(sim|true|1|ok|x)$/i.test(String(value||'').trim());
}

function rowsToCatalog(rows,stockRows){
  var cats=[],catByName={},products=[];
  var productByName={},productByCode={};
  // Produtos inativos no CATALOGO, por nome, id_produto e codigo (o ESTOQUE tambem cria produtos, entao precisa pular la)
  var inativos={nomes:{},ids:{},codigos:{},total:0};
  rows.forEach(function(row){
    if(!isInativo(row))return;
    var nome=productNameFromRow(row),id=String(getField(row,['id_produto','id produto','ID_PRODUTO','id','ID'])||''),code=codeFromRow(row);
    if(nome)inativos.nomes[norm(nome)]=true;
    if(id)inativos.ids[norm(id)]=true;
    if(code)inativos.codigos[code]=true;
    inativos.total++;
  });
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
    if(isInativo(row))return;
    addProduct(row,index,'sheet');
  });
  (stockRows||[]).forEach(function(row,index){
    if(linhaInativa(row,inativos))return;
    addProduct(row,index,'stock');
  });
  return {cats:cats,products:products,inativos:inativos};
}

function linhaInativa(row,inativos){
  if(!inativos)return false;
  var nome=productNameFromRow(row),code=codeFromRow(row),id=String(getField(row,['id_produto','id produto','ID_PRODUTO'])||'');
  return !!((nome&&inativos.nomes[norm(nome)])||(code&&inativos.codigos[code])||(id&&inativos.ids[norm(id)]));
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

function rowsToStock(rows,products,inativos){
  var byName={},byCode={};
  products.forEach(function(product){byName[norm(product.nome)]=product;if(product.codigo)byCode[String(product.codigo).toUpperCase()]=product});
  return rows.map(function(row,index){
    // pula a linha inativa ANTES do casamento por posicao (products[index])
    if(linhaInativa(row,inativos))return null;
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
  }).filter(function(row){return row&&row.productId&&(row.qtd||row.custo||row.codigo||row.estoque||row.pronto)});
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
    var stock=rowsToStock(data.estoque||[],catalog.products,catalog.inativos);
    save(CATS_KEY,catalog.cats);
    save(PRODUCTS_KEY,catalog.products);
    save(SALES_KEY,sales);
    save(STOCK_KEY,stock);
    saveQueue([]);
    var inat=catalog.inativos.total;
    alert('Pronto! Puxei da planilha: '+catalog.products.length+' produtos, '+catalog.cats.length+' categorias e '+sales.length+' vendas.'+(inat?' '+(inat===1?'1 produto inativo ficou':inat+' produtos inativos ficaram')+' de fora.':''));
    location.reload();
  }catch(err){
    console.error(err);
    alert('Não deu para puxar os dados da planilha. Confira se o aparelho está com internet e tente de novo. Se continuar, toque em "Trocar conexão".');
  }finally{setBusy('')}
}

async function syncSales(){
  newSalesToQueue();
  if(!ensureConfig())return;
  var queue=getQueue();
  if(!queue.length){alert('Tudo já está salvo na planilha.');return}
  var byId={},sales=latestSales();
  sales.forEach(function(sale){if(sale.id_venda)byId[sale.id_venda]=sale});
  var payload=queue.map(function(item){return byId[item.id_venda]}).filter(Boolean);
  if(!payload.length){saveQueue([]);renderStatus();alert('Tudo já está salvo na planilha.');return}
  setBusy('Sincronizando vendas...');
  try{
    var cfg=apiConfig();
    var response=await fetch(cfg.url,{method:'POST',body:JSON.stringify({token:cfg.token,action:'upsertVendas',vendas:payload})});
    var data=await response.json();
    if(!data.ok)throw new Error(data.error||'Resposta invalida do Sheets.');
    var sent={};payload.forEach(function(sale){sent[sale.id_venda]=true;sale.syncStatus='sincronizada';sale.updatedAt=sale.updatedAt||new Date().toISOString()});
    save(SALES_KEY,sales);
    saveQueue(getQueue().filter(function(item){return !sent[item.id_venda]}));
    if(window.marcarBackupBaixado)window.marcarBackupBaixado();
    alert(payload.length===1?'1 venda salva na planilha.':payload.length+' vendas salvas na planilha.');
  }catch(err){
    console.error(err);
    alert('Não deu para salvar na planilha. Confira se o aparelho está com internet e tente de novo. Se continuar, toque em "Trocar conexão".');
  }finally{setBusy('')}
}

function setBusy(text){if(!text)renderStatus()}

// Atualiza o botao 💾 (contador de vendas nao enviadas).
function renderStatus(){
  try{if(window.renderBackupCard)window.renderBackupCard()}catch(e){}
}

window.bancaSyncSales=syncSales;
window.bancaImportBase=importBase;
window.bancaConfigureSheets=configureApi;
window.bancaSyncInfo=syncSales;
window.bancaPendingCount=function(){return getQueue().length};
// Venda ja enviada que foi corrigida no app: entra de novo na fila (a planilha substitui as linhas daquele id_venda)
window.bancaReenviarVenda=function(id){if(!id)return;queueSale(id,new Date().toISOString());renderStatus()};
window.bancaTirarDaFila=function(id){if(!id)return;saveQueue(getQueue().filter(function(q){return q.id_venda!==id}));renderStatus()};
window.baixarRelatorioCSV=window.baixarRelatorioCSV||function(){};

migrate();
newSalesToQueue();
var oldConfirm=window.confirmarVenda;if(oldConfirm)window.confirmarVenda=function(){var r=oldConfirm.apply(this,arguments);afterSale();return r};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',renderStatus);else renderStatus();
})();
