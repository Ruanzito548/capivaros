# Capivaros Templários — correção do slug da guilda

Esta versão corrige a geração do slug da guilda para preservar caracteres acentuados.

O slug confirmado pelo endereço oficial do Armory é `capivaros-templários`.
O código usa `encodeURIComponent` ao montar a URL da API, convertendo o `á` corretamente para `%C3%A1`.

## Variável de ambiente na Vercel

Se `WOW_GUILD_SLUG` estiver definida, configure exatamente como abaixo:

`WOW_GUILD_SLUG=capivaros-templários`

Ou remova `WOW_GUILD_SLUG` para o código derivar o slug de `WOW_GUILD_NAME=Capivaros Templários`.

Mantenha também:

- `WOW_REGION=us`
- `BLIZZARD_CLIENT_ID` e `BLIZZARD_CLIENT_SECRET` já cadastrados

Depois de alterar as variáveis, faça um novo deployment. Teste `/api/roster?refresh=1` para ignorar o cache em memória.
