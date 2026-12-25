import { prisma } from "@studyverse/db";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.log("Usage: pnpm --filter @studyverse/api make-admin you@example.com");
  process.exit(1);
}

const user = await prisma.user.findUnique({ where: { email } });
if (!user) {
  console.log(`No account found for ${email}. Create the account on the website first, then run this again.`);
  await prisma.$disconnect();
  process.exit(1);
}
await prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
console.log(`${email} is now an admin. Sign out and back in to see the Manage library page.`);
await prisma.$disconnect();
