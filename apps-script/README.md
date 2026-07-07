# BANCA — Apps Script bridge

Este script cria a ponte explícita entre a PWA e a planilha oficial:

`BANCA — Base Operacional`

Ele **não faz sincronização automática**. A PWA deverá chamá-lo apenas quando a pessoa apertar `SINCRONIZAR VENDAS` ou `IMPORTAR BASE`.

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
