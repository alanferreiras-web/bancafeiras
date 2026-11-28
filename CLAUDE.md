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
- `index.html` (~3.8k linhas): app inteiro. Telas: `screen-pedidos` (Caixa), `screen-resumo`, `screen-catalogo`, `screen-escritorio` (painel/estoque/feiras), `screen-caixa-luz`, `screen-personalizar`.
- `shell.html`: iframe do `index.html` + injeta `sync-step1.js` e depois `sync-step1-v2.js`.
- `sync-step1.js`: config do Sheets, fila de sync, `SINCRONIZAR VENDAS`, `IMPORTAR BASE`.
- `sync-step1-v2.js`: correção de `id_venda` e ajustes do card do Resumo.
- `sw.js`: service worker network-first com cache `CACHE_NAME`.
- `apps-script/Code.gs` + `README.md`: ponte com a planilha "BANCA — Base Operacional" (abas CATÁLOGO, ESTOQUE, VENDAS). Ver README para contrato da API.

## Cache-busting (importante)
Ao mudar qualquer asset, atualizar a mesma string de versão (ex: `header-unified-local-20260721-1`) em:
`shell.html` (src do iframe e dos 2 scripts), `index.html` (script `sync-step1-script`) e `CACHE_NAME` em `sw.js`.
Senão o celular continua com a versão antiga.

## Dados
Tudo em `localStorage` (chaves `banca_*`: `banca_vendas`, `banca_produtos`, `banca_cats`, `banca_escritorio_estoque_v1`, `banca_sync_queue_v1`, `banca_feira_atual`...).
`id_venda` = `banca-<slug-feira>-<YYYY-MM-DD>-<NNNN>`; sync é upsert por id (não duplica).

## Segurança
URL `/exec` e `BANCA_API_TOKEN` ficam só no localStorage do aparelho. Nunca commitar token.
