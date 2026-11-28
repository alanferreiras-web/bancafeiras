# BANCA (bancafeiras)

PWA de caixa/estoque para a banca do Iorguti em feiras. HTML/JS puro, sem build, sem dependências.

## Rodar local
- Servidor estático: `python3 -m http.server 8000` na raiz do repo (no app Claude: preview `banca`).
- Abrir `http://localhost:8000/shell.html` (não `index.html` direto — o shell injeta a sincronização).

## Deploy
- GitHub Pages, branch `main`, raiz: https://alanferreiras-web.github.io/bancafeiras/
- `netlify.toml` redireciona `/` → `/shell.html` (config alternativa).
- Push em `main` = publicar. Commits em português, estilo `feat:` / `fix:`.

## Arquivos
- `index.html` (~4k linhas): app inteiro.
  - Banca (feira): abas `CAIXA` (`screen-pedidos`) e `HOJE` (`screen-resumo`, sempre o dia atual, recentes primeiro). Segurar um produto no Caixa (650ms) marca/desmarca esgotado (`ativarToqueLongoCaixa`).
  - Escritório (`screen-escritorio`, iframe via `<template id="escritorio-html-template">`): abas Painel | Catálogo | Estoque | Feiras. A aba Catálogo do iframe é um placeholder: o `#screen-catalogo` do documento pai é mostrado por cima (`bancaCatalogoNoEscritorio` / `officeSyncCatalogo`, classe `.in-office`). Feiras tem "Vendas por dia" (dias anteriores, só leitura).
  - `screen-personalizar` (aberto tocando no personagem).
- Topo: abas de ambiente (Banca | Escritório) + botão 💾 (`.top-backup-btn`) que abre o painel "Salvar vendas" (`#modal-relatorio`): salvar na planilha, baixar cópia (CSV/JSON), puxar dados, trocar conexão. A antiga tela "Caixa de luz" foi absorvida por esse painel. Selo preto = vendas não enviadas; amarelo "SALVAR" = `backupRecomendado()` (20 vendas ou R$500 desde o último salvamento; sync na planilha também conta).
- `shell.html`: iframe do `index.html` + injeta `sync-step1.js` e depois `sync-step1-v2.js`.
- `sync-step1.js`: config do Sheets, fila de sync, importação. Expõe `bancaSyncSales`, `bancaImportBase`, `bancaConfigureSheets`, `bancaPendingCount`.
- `sync-step1-v2.js`: correção de `id_venda` e ajustes do card do Resumo.
- `sw.js`: service worker network-first com cache `CACHE_NAME`.
- `apps-script/Code.gs` + `README.md`: ponte com a planilha "BANCA — Base Operacional" (abas CATÁLOGO, ESTOQUE, VENDAS). Ver README para contrato da API.

## Cache-busting e versão (importante)
Ao publicar qualquer mudança, trocar a mesma string de build (ex: `lovezin-20261127-3`) em:
`shell.html` (src do iframe e dos 2 scripts), `index.html` (`<meta name="banca-build">` e os 2 scripts no fim), `CACHE_NAME` em `sw.js` e `build` em `versao.json`.
- O app confere `versao.json` ao abrir/voltar (no máx. a cada 5 min). Se o build publicado for diferente do da página e o pedido estiver vazio, recarrega sozinho (`?u=`); com pedido aberto, espera. Uma tentativa por build por sessão (sem loop).
- Nome "fofo" da versão (mostrado no selo embaixo do personagem, ex: "versão lovezin"): `<meta name="banca-versao">` no index.html e `nome` no versao.json. O usuário escolhe o nome; só trocar quando ele pedir.
- O Guti (quem usa o iPad) é tecnofóbico: a conferência combinada é "aparece versão <nome> ✓ embaixo do bonequinho?".

## Dados
- Importação ("Puxar dados"): produtos com `ativo` = NÃO/N/FALSE/0/INATIVO no CATÁLOGO ficam de fora (Caixa, estoque); vendas antigas deles continuam. Vazio/SIM = ativo.
- Vendas: o preço é gravado em cada item na hora da venda; mudar preço não altera vendas antigas.
- `sync-step1.js` grava `id_venda`/`syncStatus` direto no localStorage; o app recarrega a memória via `recarregarVendas()` (sem isso, a venda seguinte apagava o código da anterior).
- ✕ em venda já enviada: status `editada` + volta para a fila (planilha substitui as linhas do id_venda). Tirar o último item de venda enviada não apaga na planilha (Apps Script não suporta): o app avisa para apagar à mão.
Tudo em `localStorage` (chaves `banca_*`: `banca_vendas`, `banca_produtos`, `banca_cats`, `banca_escritorio_estoque_v1`, `banca_sync_queue_v1`, `banca_feira_atual`...).
`id_venda` = `banca-<slug-feira>-<YYYY-MM-DD>-<NNNN>`; sync é upsert por id (não duplica).

## Segurança
URL `/exec` e `BANCA_API_TOKEN` ficam só no localStorage do aparelho. Nunca commitar token.

## Design (regras combinadas com o usuário)
- Estética pixel art (Press Start 2P) é proposital. Pixel só na "voz" da banca: título do topo, visor do pedido, botões de ação, selos, títulos de card. Tamanhos de pixel: 9 / 11 / 13 / 18px+. Rótulos de apoio em fonte do sistema.
- Fonte pixel desenha Ó/Á maiúsculos pequenos (parecem minúsculas): em títulos pixel, escrever sem esses acentos (aria-label com a grafia certa). Ç/Ã aparecem bem.
- Neutros: só os tokens `--tone-*` (definidos no topo de cada `<style>`). Cores saturadas (categorias, ações, alertas, assunto do Escritório) têm função, não unificar.
- Contraste: texto sempre >= 4.5:1 (uso ao sol). Verde de ação `#4a7518`, vermelho `#B83A38`; no visor preto, rótulos `#a3a097`.
- Toque: controles de uso frequente com >= 44px de altura.
- Esgotado no Caixa: segurar o produto abre painel "arraste para confirmar" (`abrirConfirmacaoEsgotado`); nada muda sem arrastar até o fim.
- Cantos: 4px (peças pequenas), 8px (cards/botões), 999px (selos). Cards com borda pixel (claro em cima/esquerda, escuro embaixo/direita).
- Escritório: cor de fundo indica assunto (verde = geral, verde-água = estoque, amarelo = feiras/dinheiro); "Resumo da feira" é o destaque (faixas duras céu/lilás/sol). Não padronizar por padronizar.
- Público: usuário pouco técnico/"AI-fóbico" — textos curtos e concretos, ações destrutivas sempre com confirmação.
- Uso principal: iPad deitado (1180×820). Celular vem depois.
