# Leilão de Centavos

Aplicação web inicial para leilões agendados, com conta de participante e painel administrativo.

## Regras de produto definidas
- Somente o administrador cadastra produtos e agenda leilões.
- Participantes podem acompanhar os leilões; lances pagos ainda não estão liberados.
- Regra planejada: cada lance custa R$ 1,00 e aumenta o preço exibido em R$ 0,01.
- Janela inicial planejada de 60 segundos; depois, contador de 15 segundos reiniciado a cada lance válido.
- Ao encerrar, vence o último participante com lance válido, sem pagamento adicional pelo produto.

## O que está implementado nesta etapa
- API Worker com health check e listagem de leilões.
- Cadastro de participante e login com hash de senha PBKDF2.
- Sessão em cookie HttpOnly/Secure/SameSite e sessão persistida no D1.
- Criação inicial e única do administrador por segredo.
- Cadastro de produtos e agendamento de leilões restritos ao administrador.
- Interface web inicial em português, listagem pública e painel administrativo.

## Ainda não implementado
Lances ao vivo, débito atômico da carteira, WebSocket/broadcast, alarmes completos das salas, recarga InfinitePay/webhook, reembolsos, upload de imagens, recuperação de senha, rate limiting, antifraude e testes automatizados. Não receber pagamentos nem operar leilões reais nesta versão.

## Implantação Cloudflare

1. Instale Node.js e rode `npm install`.
2. Entre na conta Cloudflare: `npx wrangler login`.
3. Crie o banco: `npx wrangler d1 create leilao-centavos`.
4. Copie o `database_id` retornado para `wrangler.toml`, substituindo `PREENCHER_APOS_CRIAR_O_D1`.
5. Aplique as migrações: `npx wrangler d1 migrations apply leilao-centavos --remote`.
6. Defina o segredo de bootstrap do administrador: `npx wrangler secret put ADMIN_BOOTSTRAP_KEY`.
7. Publique: `npm run deploy`.

O primeiro administrador é criado uma única vez por `POST /api/admin/bootstrap`, enviando o segredo no cabeçalho `X-Admin-Bootstrap-Key` e JSON `{"email":"seu-email","password":"uma-senha-forte-com-14-caracteres-ou-mais"}`. Faça isso somente em HTTPS e guarde o segredo fora do Git. Depois do bootstrap, o endpoint bloqueia novas criações administrativas.

## Segurança e conformidade
- Nunca commite chaves InfinitePay ou segredos.
- O crédito de carteira deve ocorrer apenas após confirmação server-side autenticada do pagamento, com referência idempotente.
- Antes de qualquer operação com dinheiro e prêmios no Brasil, obtenha análise jurídica sobre o enquadramento e autorizações aplicáveis.
- Configure domínio HTTPS, proteção contra abuso, monitoramento, backups e testes antes de abrir ao público.

## Desenvolvimento local
```bash
npm install
npm run dev
```
