# BANCA — Apps Script bridge

Este script cria a ponte explícita entre a PWA e a planilha oficial:

`BANCA — Base Operacional`

Ele **não faz sincronização automática**. A PWA chama a API apenas quando a pessoa aperta `SINCRONIZAR VENDAS` ou `IMPORTAR BASE`.

## Estado atual do projeto

Em 2026-07-14, a integração já está funcionando nos dois sentidos:

- BANCA → Google Sheets: novas vendas são sincronizadas manualmente com `SINCRONIZAR VENDAS`.
- Google Sheets → BANCA: o botão `IMPORTAR BASE` puxa a base completa da planilha e reconstrói o histórico local.
- O importador também traz `CATÁLOGO`, `ESTOQUE` e `VENDAS` para o `localStorage` da BANCA.
- A tela `RESUMO` mostra a fila de vendas pendentes e o card de configuração do Sheets.

### Arquivos locais relevantes

- `sync-step1.js`: camada de sincronização, configuração do Sheets e importação da base.
- `sync-step1-v2.js`: ajustes de interface para o card do resumo e correções de IDs.
- `index.html`: app principal da BANCA.
- `shell.html`: casca local que injeta a sincronização no app.

### Fluxo que já está pronto

1. A BANCA local abre em `shell.html` servida por `http://localhost:8000/shell.html`.
2. Em `RESUMO`, `RECONFIGURAR SHEETS` salva a URL `/exec` e o `BANCA_API_TOKEN` só neste dispositivo.
3. `SINCRONIZAR VENDAS` envia somente a fila pendente para a aba `VENDAS`.
4. `IMPORTAR BASE` lê `CATÁLOGO`, `ESTOQUE` e `VENDAS` da planilha e repovoa a base local.

## Publicar uma vez

1. Abra a planilha oficial.
2. Vá em **Extensões → Apps Script**.
3. Apague o conteúdo padrão de `Code.gs` e cole o conteúdo de `Code.gs` desta pasta.
4. Em **Configurações do projeto → Propriedades do script**, crie:
   - Nome: `BANCA_API_TOKEN`
   - Valor: uma senha longa e aleatória, guardada fora do repositório.
5. Clique em **Implantar → Nova implantação**.
6. Tipo: **Aplicativo da Web**.
7. Executar como: **você**.
8. Quem tem acesso: **qualquer pessoa com o link**.
9. Clique em **Implantar**, autorize e copie a URL `/exec`.

## Conectar a PWA

1. Toque no botão 💾 no canto superior direito da BANCA.
2. Toque em **Trocar conexão**.
3. Cole a URL `/exec` da implantação.
4. Cole o mesmo valor definido em `BANCA_API_TOKEN`.
5. Aguarde a mensagem de teste bem-sucedido.
6. Use **Salvar na planilha** para enviar somente a fila pendente.
7. Use **Puxar dados da planilha** para puxar histórico, catálogo e estoque da planilha para a BANCA.

## Teste de saúde

No navegador, abra:

```text
URL_DO_WEB_APP?action=health&token=SEU_TOKEN
```

A resposta esperada contém `"ok":true`.

## Contrato da API

### Ler base completa

```text
GET ?action=base&token=SEU_TOKEN
```

Retorna `catalogo`, `estoque` e `vendas`.

### Sincronizar vendas

```json
POST {
  "token": "SEU_TOKEN",
  "action": "upsertVendas",
  "vendas": [
    {
      "id_venda": "banca-poccon-2026-07-07-0001",
      "origem": "caixa",
      "data": "07/07/2026",
      "hora": "14:32",
      "feira": "PocCon",
      "num": 1,
      "itens": [
        {"nome":"Adesivos","qty":2,"preco":5,"brinde":false}
      ],
      "total": 10,
      "ajusteTotal": 0,
      "valorBrindes": 0,
      "updatedAt": "2026-07-07T17:32:00.000Z"
    }
  ]
}
```

Para cada `id_venda`, o script apaga as linhas anteriores daquela venda e grava o conjunto novo. Assim, repetir uma sincronização não duplica o histórico.

## Segurança

- Não coloque `BANCA_API_TOKEN` em GitHub.
- Não use chave de conta Google, `service_role` ou credenciais da planilha na PWA.
- O token será inserido na configuração local da PWA no passo de conexão, não no repositório.
