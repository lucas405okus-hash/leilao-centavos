# Cloudflare Account MCP Connector

A separate, read-only MCP Streamable HTTP Worker for inspecting a Cloudflare account. It is kept separate from the Leilão de Centavos application Worker.

## Tools
- `cloudflare_list_accounts`
- `cloudflare_list_workers`
- `cloudflare_list_d1_databases`

This first version is intentionally read-only. It cannot deploy code, modify DNS, create databases, or change billing/security settings.

## Required secrets
Set these with Wrangler; never commit them:
- `CLOUDFLARE_API_TOKEN`: Cloudflare API token with only Account:Read, Workers Scripts:Read, and D1:Read permissions for the intended account.
- `MCP_ACCESS_TOKEN`: a separate, high-entropy random bearer secret used to protect the MCP endpoint.
- `CLOUDFLARE_ACCOUNT_ID`: account ID used for account-scoped Workers and D1 listing.

## Deploy
From this directory:
```sh
npx wrangler secret put CLOUDFLARE_API_TOKEN
npx wrangler secret put MCP_ACCESS_TOKEN
npx wrangler secret put CLOUDFLARE_ACCOUNT_ID
npx wrangler deploy
```

The deployed URL is the MCP endpoint. Requests use Streamable HTTP POST with `Authorization: Bearer <MCP_ACCESS_TOKEN>`.

## Security notes
- Use a dedicated API token restricted to one account and read-only permissions.
- Do not paste API tokens into GitHub, chat, source code, or browser JavaScript.
- Rotate the token immediately if it is exposed.
- This initial bearer-token transport may require a compatible MCP client or an authenticated gateway. ChatGPT custom connector authentication compatibility must be verified before relying on it.
- Do not add write tools until read-only connection and authorization are verified.
