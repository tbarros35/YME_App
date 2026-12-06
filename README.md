# YME APP — Plataforma Interna de Membros

> Progressive Web App (PWA) interna da **Young Minho Enterprise** para avaliações **SAD**, **Carteira YME**
> (saldo, pedidos de utilização e reembolsos), **Calendário** de atividades, **Minha Jornada** e **Suporte**,
> com backoffice para a Direção, RH e Legal & Finance.

## Funcionalidades

1. **Acesso e conta**
   - Login com email institucional; recuperação de palavra-passe por email ("Esqueci-me da palavra-passe").
   - Contas novas recebem um link de ativação: cada membro escolhe a sua palavra-passe (a Direção nunca a vê).
   - Perfil: foto, alterar palavra-passe, notificações push, link do calendário para o telemóvel,
     exportação dos dados pessoais (RGPD) e "terminar sessão em todos os dispositivos".
2. **Minha Jornada (Dashboard)**: média SAD, saldo disponível, próximas atividades, percurso na YME e contactos
   úteis (ExBo, RH, Legal & Finance).
3. **Avaliação SAD & Analytics**: evolução das notas, radar de competências e relatório PDF de cada avaliação.
4. **Carteira YME**: saldo disponível (descontando pedidos pendentes), extrato, pedidos de utilização de saldo e
   pedidos de reembolso com fatura.
5. **Calendário**: eventos por categoria, confirmação de presença (Vou / Talvez / Não vou), atalho para o Google
   Calendar e subscrição `.ics` pessoal.
6. **Backoffice**: membros (com envio de links de ativação/redefinição e registo de auditoria), SAD, carteira e
   aprovação de pedidos, eventos e tickets de suporte — cada área visível apenas a quem tem permissão.
7. **PWA**: instalável (Android/iOS/desktop), funciona com ligação fraca, aviso de nova versão e notificações push.

## Tecnologia

| Camada | Stack |
|---|---|
| Frontend | React 18, Vite 5, TypeScript, Tailwind, React Query, vite-plugin-pwa (Workbox) |
| Backend | Node 20, Express 4, Prisma 5, Zod, JWT, web-push |
| Base de dados | PostgreSQL 16 |
| Infra | Docker Compose numa VM Oracle Cloud Always Free, atrás do Cloudflare |

## Desenvolvimento local

```bash
docker compose up -d postgres          # base de dados em 127.0.0.1:5432
cd backend && cp .env.example .env     # ajustar se necessário
npm ci && npx prisma migrate deploy && npx tsx prisma/seed.ts
npm run dev                            # API em http://localhost:3001

cd ../frontend && npm ci && npm run dev  # app em http://localhost:5173
```

Testes e verificações: `npm run typecheck` e `npm test` no backend; `npm run build` no frontend.
O GitHub Actions corre tudo isto em cada push (`.github/workflows/ci.yml`).

Alterações ao modelo de dados: editar `backend/prisma/schema.prisma` e criar uma migração com
`npx prisma migrate dev --name descricao`.

## Produção

- Operação, segurança, backups e restauro: [`ops/README-ops.md`](ops/README-ops.md)
- Passagem de pasta entre mandatos: [`MANUAL_PASSAGEM_DE_PASTA.md`](MANUAL_PASSAGEM_DE_PASTA.md)

> ⚠️ Nunca fazer commit de `.env`, exportações de membros (`backend/private-data/`), backups ou certificados.
