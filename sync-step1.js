(function(){
  'use strict';

  var SALES_KEY='banca_vendas';
  var QUEUE_KEY='banca_sync_queue_v1';
  var FLAG_IMPORT='__bancaImporting';
  var FLAG_MIGRATION='__bancaMigrating';

  function parseJSON(value,fallback){
    try{return JSON.parse(value||'');}catch(err){return fallback;}
  }
  function pad4(value){return String(value||0).padStart(4,'0');}
  function slug(value){
    var text=String(value||'banca').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
    text=text.replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
    return text||'banca';
  }
  function isoDateFromBR(value){
    var match=String(value||'').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if(match)return match[3]+'-'+String(match[2]).padStart(2,'0')+'-'+String(match[1]).padStart(2,'0');
    return new Date().toISOString().slice(0,10);
  }
  function stableId(venda,index){
    var fair=slug(venda.feira||localStorage.getItem('banca_feira_atual')||'banca');
    var date=isoDateFromBR(venda.data);
    var number=parseInt(venda.num,10);
    if(!number)number=index+1;
    return 'banca-'+fair+'-'+date+'-'+pad4(number);
  }
  function queue(){return parseJSON(localStorage.getItem(QUEUE_KEY),[]);}
  function saveQueue(items){localStorage.setItem(QUEUE_KEY,JSON.stringify(items));}
  function queueUpsert(id,updatedAt){
    var items=queue();
    var found=false;
    for(var i=0;i<items.length;i++){
      if(items[i].id_venda===id){items[i].acao='upsert';items[i].updated_at=updatedAt;found=true;break;}
    }
    if(!found)items.push({id_venda:id,acao:'upsert',updated_at:updatedAt});
    saveQueue(items);
  }
  function migrateSales(){
    var list=parseJSON(localStorage.getItem(SALES_KEY),[]);
    if(!Array.isArray(list)||!list.length)return;
    var changed=false;
    for(var i=0;i<list.length;i++){
      var v=list[i]||{};
      if(!v.id_venda){
        v.id_venda=stableId(v,i);
        v.id=v.id_venda;
        if(!v.origem)v.origem='histórico';
        v.syncStatus='importada';
        if(!v.updatedAt)v.updatedAt=new Date().toISOString();
        changed=true;
      }
    }
    if(changed){
      window[FLAG_MIGRATION]=true;
      localStorage.setItem(SALES_KEY,JSON.stringify(list));
      window[FLAG_MIGRATION]=false;
    }
  }
  function normalizeOnSave(raw){
    var list=parseJSON(raw,[]);
    if(!Array.isArray(list))return raw;
    var now=new Date().toISOString();
    var isImport=!!window[FLAG_IMPORT]||!!window[FLAG_MIGRATION];
    for(var i=0;i<list.length;i++){
      var v=list[i]||{};
      var wasNew=!v.id_venda;
      if(wasNew){
        v.id_venda=stableId(v,i);
        v.id=v.id_venda;
        v.origem=v.origem||'caixa';
        v.syncStatus=isImport?'importada':'pendente';
        v.updatedAt=v.updatedAt||now;
        if(!isImport)queueUpsert(v.id_venda,v.updatedAt);
      }else{
        v.id=v.id_venda;
        if(!v.origem)v.origem=isImport?'histórico':'caixa';
        if(!v.syncStatus)v.syncStatus=isImport?'importada':'pendente';
        if(!v.updatedAt)v.updatedAt=now;
        if(v.syncStatus==='pendente'&&!isImport)queueUpsert(v.id_venda,now);
      }
      list[i]=v;
    }
    return JSON.stringify(list);
  }

  var nativeSetItem=Storage.prototype.setItem;
  Storage.prototype.setItem=function(key,value){
    if(key===SALES_KEY){value=normalizeOnSave(value);}
    return nativeSetItem.call(this,key,value);
  };

  function csvEscape(v){return '"'+String(v==null?'':v).replace(/"/g,'""')+'"';}
  function numberCSV(value){
    var raw=String(value==null?'':value).trim().replace(/^"|"$/g,'').replace(/R\$/gi,'').replace(/\s/g,'');
    if(!raw)return 0;
    if(raw.indexOf('.')>-1&&raw.indexOf(',')>-1){raw=raw.lastIndexOf(',')>raw.lastIndexOf('.')?raw.replace(/\./g,'').replace(',','.'):raw.replace(/,/g,'');}
    else if(raw.indexOf(',')>-1){raw=raw.replace(/\./g,'').replace(',','.');}
    var n=parseFloat(raw);return isFinite(n)?n:0;
  }
  function normalizeHeader(value){return String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,'_');}
  function parseCSV(text){
    var delimiter=text.indexOf(';')>-1?';':',';
    var rows=[],row=[],cell='',quoted=false;
    for(var i=0;i<text.length;i++){
      var c=text.charAt(i),next=text.charAt(i+1);
      if(c==='"'){if(quoted&&next==='"'){cell+='"';i++;}else{quoted=!quoted;}}
      else if(c===delimiter&&!quoted){row.push(cell);cell='';}
      else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&next==='\n')i++;row.push(cell);cell='';if(row.join('').trim())rows.push(row);row=[];}
      else{cell+=c;}
    }
    row.push(cell);if(row.join('').trim())rows.push(row);
    return rows;
  }
  function makeImportedSale(id,row,index,header){
    function get(name){var p=header.indexOf(name);return p>-1?String(row[p]||'').trim():'';}
    var data=get('data')||new Date().toLocaleDateString('pt-BR');
    var feira=get('feira')||data;
    var num=get('venda')||get('numero_venda')||String(index+1);
    return {num:parseInt(num,10)||num,id:id,id_venda:id,hora:get('hora'),data:data,feira:feira,itens:[],total:numberCSV(get('total_final')),subtotalOriginal:0,valorBrindes:numberCSV(get('valor_brindes')),ajusteTotal:numberCSV(get('ajuste_total')),origem:get('origem')||'histórico',syncStatus:'importada',updatedAt:get('atualizado_em')||new Date().toISOString()};
  }
  function importCSV(event){
    var file=event.target.files&&event.target.files[0];if(!file)return;
    var reader=new FileReader();
    reader.onload=function(){
      try{
        var matrix=parseCSV(String(reader.result||'').replace(/^\uFEFF/,''));
        if(matrix.length<2)throw new Error('CSV vazio');
        var header=matrix[0].map(normalizeHeader);
        var required=['data','produto','quantidade','preco_unitario','total_final'];
        for(var r=0;r<required.length;r++){if(header.indexOf(required[r])<0)throw new Error('CSV incompatível');}
        var groups={},order=[],lines=0;
        for(var i=1;i<matrix.length;i++){
          var row=matrix[i];
          var productIndex=header.indexOf('produto');
          if(!String(row[productIndex]||'').trim())continue;
          var idIndex=header.indexOf('id_venda');
          var saleIndex=header.indexOf('venda');
          var dataIndex=header.indexOf('data');
          var hourIndex=header.indexOf('hora');
          var rawId=idIndex>-1?String(row[idIndex]||'').trim():'';
          var fallback={num:saleIndex>-1?row[saleIndex]:i,data:dataIndex>-1?row[dataIndex]:'',hora:hourIndex>-1?row[hourIndex]:'',feira:header.indexOf('feira')>-1?row[header.indexOf('feira')]:''};
          var id=rawId||stableId(fallback,i);
          if(!groups[id]){groups[id]=makeImportedSale(id,row,i,header);order.push(id);}
          function get(name){var p=header.indexOf(name);return p>-1?String(row[p]||'').trim():'';}
          var gift=['sim','true','1'].indexOf(normalizeHeader(get('brinde')))>-1;
          groups[id].itens.push({nome:get('produto'),qty:numberCSV(get('quantidade'))||1,preco:numberCSV(get('preco_unitario')),brinde:gift});
          lines++;
        }
        if(!order.length)throw new Error('Sem linhas válidas');
        var local=parseJSON(localStorage.getItem(SALES_KEY),[]), pending={};
        for(var p=0;p<local.length;p++){if(local[p].syncStatus==='pendente')pending[local[p].id_venda]=true;}
        var conflicts=[];
        for(var c=0;c<order.length;c++){if(pending[order[c]])conflicts.push(order[c]);}
        var message='Importar '+order.length+' vendas e '+lines+' linhas de produtos?';
        if(conflicts.length)message+='\n\n'+conflicts.length+' venda(s) pendente(s) no iPad têm o mesmo ID. Usar a versão do CSV para elas?';
        if(!confirm(message))return;
        var imported={},maxNum=0;
        for(var j=0;j<order.length;j++){
          var sale=groups[order[j]];
          sale.subtotalOriginal=sale.itens.reduce(function(sum,item){return sum+(item.brinde?0:item.preco*item.qty);},0);
          if(!sale.total&&sale.subtotalOriginal)sale.total=sale.subtotalOriginal;
          imported[sale.id_venda]=sale;
          maxNum=Math.max(maxNum,parseInt(sale.num,10)||0);
        }
        var merged=[];
        for(var k=0;k<local.length;k++){if(!imported[local[k].id_venda])merged.push(local[k]);}
        for(var z=0;z<order.length;z++)merged.unshift(imported[order[z]]);
        window[FLAG_IMPORT]=true;
        localStorage.setItem(SALES_KEY,JSON.stringify(merged));
        window[FLAG_IMPORT]=false;
        var queueItems=queue().filter(function(item){return !imported[item.id_venda];});saveQueue(queueItems);
        var counter=parseInt(localStorage.getItem('banca_counter')||'0',10);if(maxNum>counter)localStorage.setItem('banca_counter',String(maxNum));
        alert(order.length+' venda(s) importada(s). A base foi atualizada sem duplicar IDs.');
        window.location.reload();
      }catch(err){console.error(err);alert('Não consegui importar esse CSV. Use um CSV exportado pela BANCA ou com as colunas obrigatórias.');}
      event.target.value='';
    };
    reader.readAsText(file,'utf-8');
  }
  function downloadCSV(){
    var sales=parseJSON(localStorage.getItem(SALES_KEY),[]);
    var rows=[['id_venda','origem','data','feira','hora','venda','produto','quantidade','preço_unitário','subtotal','brinde','valor_brindes','ajuste_total','total_final']];
    sales.slice().sort(function(a,b){return (parseInt(a.num,10)||0)-(parseInt(b.num,10)||0);}).forEach(function(v){
      (v.itens||[]).forEach(function(item){
        var subtotal=item.brinde?0:(Number(item.preco)||0)*(Number(item.qty)||0);
        rows.push([v.id_venda||stableId(v,0),v.origem||'',v.data||'',v.feira||'',v.hora||'',v.num||'',item.nome||'',item.qty||0,Number(item.preco||0).toFixed(2),subtotal.toFixed(2),item.brinde?'sim':'nao',Number(v.valorBrindes||0).toFixed(2),Number(v.ajusteTotal||0).toFixed(2),Number(v.total||0).toFixed(2)]);
      });
    });
    var csv='\ufeff'+rows.map(function(row){return row.map(csvEscape).join(';');}).join('\r\n');
    var blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='relatorio_banca_'+new Date().toISOString().slice(0,10)+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},500);
    if(typeof window.marcarBackupBaixado==='function')window.marcarBackupBaixado();
    if(typeof window.fecharModalRelatorio==='function')window.fecharModalRelatorio();
  }
  function renderSyncStatus(){
    var host=document.getElementById('banca-sync-status');if(!host)return;
    var count=queue().length;
    host.innerHTML='<div class="banca-sync-card"><div class="banca-sync-label">'+(count?count+' '+(count===1?'VENDA PENDENTE':'VENDAS PENDENTES'):'BASE LOCAL')+'</div><div class="banca-sync-copy">'+(count?'Prontas para sincronizar quando a conexão com a planilha for ativada.':'Nenhuma venda aguardando envio.')+'</div><div class="banca-sync-actions"><button type="button" onclick="window.bancaSyncInfo()">SINCRONIZAR VENDAS</button><button type="button" onclick="window.abrirImportadorHistorico()">IMPORTAR BASE</button></div></div>';
  }
  function mountUI(){
    var actions=document.querySelector('#screen-resumo .summary-actions');
    if(actions&&!document.getElementById('banca-sync-status')){
      var host=document.createElement('div');host.id='banca-sync-status';actions.parentNode.insertBefore(host,actions.nextSibling);
      var style=document.createElement('style');style.textContent='.banca-sync-card{margin:14px 0 22px;padding:13px 14px;border:1px solid #d8d7d2;border-radius:12px;background:#fffdfa}.banca-sync-label{font-family:"Press Start 2P",monospace;font-size:8px;line-height:1.45}.banca-sync-copy{margin-top:8px;font-size:12px;line-height:1.35;color:#666}.banca-sync-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.banca-sync-actions button{border:1px solid #bbb7ad;background:#eeece5;border-radius:8px;padding:9px 10px;font-size:10px;font-weight:700;cursor:pointer}.banca-sync-actions button:first-child{background:#1a1a1a;color:#fffdfa;border-color:#1a1a1a}';document.head.appendChild(style);
    }
    renderSyncStatus();
  }
  window.bancaSyncInfo=function(){var count=queue().length;alert(count+' '+(count===1?'venda está pendente':'vendas estão pendentes')+' no iPad. A conexão com a planilha será ligada no próximo passo.');};

  migrateSales();
  window.importarHistoricoCSV=importCSV;
  window.baixarRelatorioCSV=downloadCSV;
  var oldRender=window.renderSummary;
  if(typeof oldRender==='function'){
    window.renderSummary=function(){var result=oldRender.apply(this,arguments);mountUI();return result;};
  }
  var oldShow=window.showScreen;
  if(typeof oldShow==='function'){
    window.showScreen=function(){var result=oldShow.apply(this,arguments);if(arguments[0]==='resumo')setTimeout(mountUI,0);return result;};
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mountUI);else mountUI();
})();