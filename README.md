This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Roster do WoW Forever

A página `/time/wowtbc` carrega os personagens diretamente do roster da guilda na API da Blizzard; ela não depende dos membros cadastrados no Firebase. Configure no ambiente do servidor:

- `BLIZZARD_CLIENT_ID` e `BLIZZARD_CLIENT_SECRET`
- `WOW_REGION` (opcional; padrão `us`)
- `WOW_GUILD_NAME` (opcional; padrão `Capivaros Templários`)
- `WOW_GUILD_SLUG` (opcional; padrão derivado do nome, preservando acentos)

O roster e os detalhes dos personagens ficam no cache de dados do Next.js por uma hora. Após esse período, o próximo acesso inicia a atualização; não há atualização agendada sem acessos. Use `/api/roster?refresh=1` para atualizar o roster imediatamente e invalidar os detalhes em cache. Os cartões permitem abrir o perfil do personagem; `/api/character?name=...` carrega imagem, equipamentos, talentos e atributos sob demanda. Respostas incompletas por falhas da Blizzard não ficam no cache de uma hora; o roster incompleto é mantido em memória por até 20 segundos antes de tentar novamente. A persistência e o compartilhamento do cache dependem da infraestrutura de hospedagem.

No perfil, passe o mouse sobre um equipamento (ou selecione-o no celular ou com o teclado) para ver os dados fornecidos pela Blizzard para o WoW Forever. Quando disponíveis, são exibidos aparência, vínculo, tipo, atributos, peças e bônus de conjunto, durabilidade, requisitos e preço de venda. Encantamentos e efeitos sem cor informada aparecem em verde. A seta ao lado abre o item no Wowhead.

A aba de talentos usa as posições, ícones e pontos fornecidos pela Blizzard; passe o mouse ou selecione um talento para ver seus detalhes junto ao ícone. As árvores estáticas de cada classe também ficam em cache por uma hora e não são invalidadas pela atualização do roster. Se os dados estiverem indisponíveis ou não puderem ser relacionados com segurança, o perfil mostra a lista de talentos em vez de uma árvore presumida.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
