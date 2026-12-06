/**
 * Corre no arranque do contentor, antes do servidor:
 *  - Bases de dados criadas com a versão antiga ("prisma db push") não têm histórico de migrações.
 *    Nesse caso marcamos a migração inicial (0_init) como já aplicada (baseline), sem tocar nos dados.
 *  - Depois aplicamos as migrações pendentes com "prisma migrate deploy" (nunca apaga dados,
 *    ao contrário do "db push" que se usava antes).
 */
import { execSync } from 'child_process';
import { PrismaClient } from '@prisma/client';

const run = (cmd: string) => execSync(cmd, { stdio: 'inherit' });

async function main() {
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.$queryRaw<Array<{ users: string | null; migrations: string | null }>>`
      SELECT to_regclass('public.users')::text AS users,
             to_regclass('public._prisma_migrations')::text AS migrations`;
    const { users, migrations } = rows[0];
    if (users && !migrations) {
      console.log('📦 Base de dados existente sem histórico de migrações: a registar baseline 0_init...');
      run('npx prisma migrate resolve --applied 0_init');
    }
  } finally {
    await prisma.$disconnect();
  }
  run('npx prisma migrate deploy');
}

main().catch((err) => {
  console.error('❌ Falha nas migrações:', err);
  process.exit(1);
});
