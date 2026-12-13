/**
 * Delete what we hold for a person who wrote to us (privacy policy §8; OPERATIONS.md "A person asks to be deleted").
 * Shows what it would do; deletes only with --yes, which cannot be undone:
 *   npx tsx --env-file=.env.prod scripts/forget-person.ts --instagram <username> [--yes]
 *   npx tsx --env-file=.env.prod scripts/forget-person.ts --whatsapp <number> [--yes]
 */
import "dotenv/config";
import "@server/inbox/inbox.jobs";
import "@server/audience/audience.jobs";
import "@server/automations/automations.jobs";
import { contactFromArgs, personDeletion } from "@server/channels/person-deletion.service";
import { prisma } from "@server/shared/prisma";

async function main() {
  const args = process.argv.slice(2);
  const contact = contactFromArgs(args.filter((a) => a !== "--yes"));
  if (!contact) throw new Error("Usage: --instagram <username> | --whatsapp <number> [--yes]. A number without +code is read as Indian.");
  const host = new URL(process.env.DATABASE_URL ?? "postgres://unset").hostname;
  const who = contact.platform === "instagram" ? `@${contact.handle}` : contact.phoneE164;
  const { found, ids } = await personDeletion.idsOf(contact);
  console.log(`[forget-person] database ${host}; ${contact.platform} ${who}; seen in chats under ${found} id(s).`);
  if (found === 0) {
    console.log(
      contact.platform === "instagram"
        ? "[forget-person] No chat names this username. Do not confirm a deletion: ask which shop they wrote to and when."
        : "[forget-person] No chat holds this number; their contacts and consent, if any, will still go.",
    );
    if (contact.platform === "instagram") return;
  }
  if (!args.includes("--yes")) {
    console.log(`[forget-person] Dry run. Add --yes to delete what we hold under ${ids.length} id(s).`);
    return;
  }
  await personDeletion.forgetByContact(contact);
  console.log(`[forget-person] Deleted. Confirm to the person by email.`);
}

main()
  .catch((error: unknown) => {
    // One line: a database error goes on to echo the query's arguments, which here are the person's.
    console.error("[forget-person] failed:", error instanceof Error ? error.message.split("\n")[0].slice(0, 200) : "error");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
