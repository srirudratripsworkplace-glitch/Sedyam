import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
const prisma = new PrismaClient();
async function main() {
  const email = process.env.ADMIN_EMAIL || 'admin@sedyam.in';
  const password = process.env.ADMIN_PASSWORD || 'SedyamAdmin123!';
  const passwordHash = await bcrypt.hash(password, 12);
  await prisma.admin.upsert({ where: { email }, update: { passwordHash }, create: { email, passwordHash } });
  console.log(`Admin credentials reset for ${email}.`);
}
main().finally(() => prisma.$disconnect());
