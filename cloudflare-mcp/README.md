# Conector MCP da conta Cloudflare

Este é um Worker separado do site/API do Leilão de Centavos. Ele expõe ferramentas MCP **somente de leitura** para consultar a conta Cloudflare.

## Ferramentas disponíveis

- `cloudflare_list_accounts`: lista as contas visíveis ao token.
- `cloudflare_list_workers`: lista os Workers da conta configurada.
- `cloudflare_list_d1_databases`: lista os bancos D1 da conta configurada.

Não cria nem altera Workers, DNS, bancos, cobrança ou configurações de segurança.

## Implantação pelo painel Cloudflare + GitHub

Crie um Worker separado com estes valores:

| Campo | Valor |
|---|---|
| Repositório | `lucas405okus-hash/leilao-centavos` |
| Branch de produção | `main` |
| Diretório raiz | `cloudflare-mcp` |
| Comando de build | deixar vazio |
| Comando de implantação | `npx wrangler deploy` |

O arquivo de configuração já está em `cloudflare-mcp/wrangler.toml`. Não use a pasta raiz do repositório para este Worker, pois ela contém o aplicativo principal do leilão.

Nome esperado do Worker: `cloudflare-account-mcp`.

## Segredos obrigatórios

Configure em **Worker > Settings > Variables and Secrets**. Use o tipo Secret para os dois primeiros:

- `CLOUDFLARE_API_TOKEN`: token dedicado com permissões somente de leitura: Account:Read, Workers Scripts:Read e D1:Read, restrito à conta desejada.
- `MCP_ACCESS_TOKEN`: segredo aleatório forte e exclusivo para proteger o endpoint MCP.
- `CLOUDFLARE_ACCOUNT_ID`: ID da conta Cloudflare que será consultada.

Nunca coloque esses valores no código, no GitHub, em mensagens ou no navegador. Se algum token for exposto, revogue-o e crie outro.

## Verificação após implantação

Abra a URL atribuída ao Worker. Uma resposta textual indicando que o conector está em execução confirma apenas que o Worker responde por HTTP; **não confirma** autenticação MCP nem acesso à API Cloudflare.

O endpoint MCP recebe requisições JSON-RPC por HTTP POST com `Authorization: Bearer <MCP_ACCESS_TOKEN>`.

A compatibilidade da autenticação por bearer token com o cliente MCP que será usado precisa ser validada antes de cadastrar o conector no ChatGPT. Não considere o conector operacional até testar `initialize`, `tools/list` e uma chamada real de ferramenta.

## Segurança e limites

- Esta primeira versão é somente de leitura.
- Não adicione permissões de escrita ao token.
- Não use o token da conta principal nem reutilize credenciais de outros projetos.
- O Worker MCP é separado do Worker do leilão (`leilao-centavos`).
