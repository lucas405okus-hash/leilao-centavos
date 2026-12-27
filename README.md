# Leilão de Centavos

Plataforma de leilões ao vivo com lances pagos, carteira pré-paga e painel administrativo.

## Estado atual
Estrutura inicial do projeto. Ainda **não está pronto para receber pagamentos nem operar publicamente**. Antes da operação real, é necessário validar o enquadramento jurídico/regulatório no Brasil e concluir autenticação, painel administrativo, carteira, integração InfinitePay com webhook verificado, testes de concorrência e publicação.

## Regras funcionais definidas
- Apenas o administrador cadastra produtos e agenda leilões.
- Visitantes podem assistir; somente usuários autenticados com saldo confirmado podem ofertar.
- Cada lance custa R$ 1,00 e aumenta o preço exibido em R$ 0,01.
- Sala no horário agendado; janela inicial de 60 segundos.
- Depois, cada lance válido reinicia o prazo de 15 segundos.
- Ao terminar, o último lance válido vence, sem cobrança adicional pelo produto.

## Arquitetura
- Cloudflare Workers: API e aplicação web.
- Durable Objects: coordenação da sala e temporizador.
- D1: usuários, produtos, leilões, carteira e livro-razão.
- R2: imagens de produtos (a configurar).
- InfinitePay: recarga; crédito apenas após confirmação server-side autenticada e idempotente.

## Desenvolvimento
```bash
npm install
npm run dev
```

Configure os recursos Cloudflare e preencha os IDs em `wrangler.toml` antes de publicar. Consulte [Durable Objects](https://developers.cloudflare.com/durable-objects/) e [D1](https://developers.cloudflare.com/d1/).

## Segurança
Nunca coloque chaves da InfinitePay no frontend, Git ou mensagens. Use secrets do Wrangler. Não habilite lances pagos reais até concluir revisão jurídica, antifraude, política de reembolso e testes.
