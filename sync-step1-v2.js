(function(){
'use strict';
function slug(value){var text=String(value||'banca').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');return text||'banca'}
function dateISO(value){var m=String(value||'').match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);return m?m[3]+'-'+String(m[2]).padStart(2,'0')+'-'+String(m[1]).padStart(2,'0'):new Date().toISOString().slice(0,10)}
function correctId(sale,index){var fair=String(sale.feira||'');if(/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(fair))fair='';var n=parseInt(sale.num,10)||index+1;return 'banca-'+slug(fair||localStorage.getItem('banca_feira_atual')||'banca')+'-'+dateISO(sale.data)+'-'+String(n).padStart(4,'0')}
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key)||'')}catch(e){return fallback}}
function repairNewest(){var sales=read('banca_vendas',[]),queue=read('banca_sync_queue_v1',[]),changed=false;for(var i=0;i<sales.length;i++){var sale=sales[i];if(sale&&sale.syncStatus==='pendente'){var desired=correctId(sale,i);if(sale.id_venda!==desired){var old=sale.id_venda;sale.id_venda=desired;sale.id=desired;for(var q=0;q<queue.length;q++){if(queue[q].id_venda===old)queue[q].id_venda=desired}changed=true}}}if(changed){var seen={};queue=queue.filter(function(item){if(seen[item.id_venda])return false;seen[item.id_venda]=true;return true});localStorage.setItem('banca_vendas',JSON.stringify(sales));localStorage.setItem('banca_sync_queue_v1',JSON.stringify(queue))}}
function tuneUI(){var button=document.querySelector('#screen-resumo .report-btn.sheets');if(button){button.textContent='SINCRONIZAR VENDAS';button.onclick=function(){window.bancaSyncSales?window.bancaSyncSales():window.bancaSyncInfo()}}}
var previous=window.confirmarVenda;if(previous){window.confirmarVenda=function(){var result=previous.apply(this,arguments);setTimeout(function(){repairNewest();if(window.renderSummary)window.renderSummary()},15);return result}}
window.enviarRelatorioSheets=function(){window.bancaSyncSales?window.bancaSyncSales():window.bancaSyncInfo()};
repairNewest();
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',tuneUI);else tuneUI();
})();
