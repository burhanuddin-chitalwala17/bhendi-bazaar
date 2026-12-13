import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { APP_SUPPORT_EMAIL, LEGAL, SUPPORT_WHATSAPP } from "@/lib/config";
import { whatsappSupportUrl } from "@/lib/support-contact";
import { ROUTES } from "@server/shared/routes";
import { PRIVACY_PAGE_COPY, PRIVACY_SECTIONS, type PolicyBlock } from "./privacy-policy-copy";

const LINK = "text-primary underline-offset-4 hover:underline";

/** `**bold**` and `*italic*` in the copy, nothing more. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).map((part, i) =>
        part.startsWith("**") ? (
          <strong key={i} className="font-semibold text-foreground">{part.slice(2, -2)}</strong>
        ) : part.startsWith("*") && part.length > 1 ? (
          <em key={i}>{part.slice(1, -1)}</em>
        ) : (
          part
        ),
      )}
    </>
  );
}

function Block({ block }: { block: PolicyBlock }) {
  if ("p" in block) return <p><Rich text={block.p} /></p>;
  if ("h3" in block) return <h3 className="pt-1 font-semibold text-foreground">{block.h3}</h3>;
  if ("bullets" in block) {
    return (
      <ul className="list-disc space-y-1.5 pl-5">
        {block.bullets.map((b, i) => <li key={i}><Rich text={b} /></li>)}
      </ul>
    );
  }
  // A two-column table, stacked on a phone and side by side from md:, where its headings show.
  const [termHead, detailHead] = block.table.head;
  return (
    <dl className="divide-y divide-border rounded-card border border-border">
      <div aria-hidden className="hidden p-3 font-semibold text-foreground md:grid md:grid-cols-2 md:gap-4">
        <span>{termHead}</span>
        <span>{detailHead}</span>
      </div>
      {block.table.rows.map(([term, detail], i) => (
        <div key={i} className="space-y-1 p-3 md:grid md:grid-cols-2 md:gap-4 md:space-y-0">
          <dt className="font-medium text-foreground"><Rich text={term} /></dt>
          <dd><Rich text={detail} /></dd>
        </div>
      ))}
    </dl>
  );
}

function Mail({ to }: { to: string }) {
  return <a href={`mailto:${to}`} className={LINK}>{to}</a>;
}

function WhatsApp() {
  return (
    <a href={whatsappSupportUrl()} target="_blank" rel="noopener noreferrer" className={LINK}>
      {SUPPORT_WHATSAPP.display}
    </a>
  );
}

/** Contact and the deletion route are facts from config and the deployment, so they are placed here, not in copy. */
function Extra({ id, origin }: { id: string; origin: string }) {
  const grievance = LEGAL.grievanceOfficer;
  if (id === "rights") {
    return (
      <>
        <ul className="list-disc space-y-1.5 pl-5">
          <li><Rich text={PRIVACY_PAGE_COPY.deletionLink(`${origin}${ROUTES.dataDeletion("")}`)} /></li>
        </ul>
        <p>
          {PRIVACY_PAGE_COPY.writeTo}<Mail to={grievance.email} />{PRIVACY_PAGE_COPY.orWhatsapp}<WhatsApp />
          <Rich text={PRIVACY_PAGE_COPY.actOnDeletion} />
        </p>
      </>
    );
  }
  if (id === "contact") {
    return (
      <>
        <p>
          <strong className="font-semibold text-foreground">{PRIVACY_PAGE_COPY.contactLabel}</strong>{" "}
          <Mail to={APP_SUPPORT_EMAIL} /> · <WhatsApp />
        </p>
        <p>
          <strong className="font-semibold text-foreground">{PRIVACY_PAGE_COPY.grievanceLabel}</strong>
          {PRIVACY_PAGE_COPY.grievanceBasis}
          <br />
          {grievance.name}, {grievance.designation}, <Mail to={grievance.email} />, {LEGAL.address}
        </p>
        <p>{PRIVACY_PAGE_COPY.grievancePromise}</p>
      </>
    );
  }
  return null;
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    // The sticky header is 56px on a phone and 80px from `sm:`; the offset keeps a jump from hiding the heading.
    <section id={id} className="scroll-mt-20 space-y-3 sm:scroll-mt-24">
      <h2 className="font-heading text-xl font-semibold text-foreground">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">{children}</div>
    </section>
  );
}

export function PrivacyPolicy({ updatedOn, origin }: { updatedOn: string; origin: string }) {
  return (
    <div className="space-y-10">
      <div className="space-y-3 text-sm leading-relaxed text-muted-foreground">
        <p className="text-xs">{PRIVACY_PAGE_COPY.lastUpdated(updatedOn)}</p>
        <p><Rich text={PRIVACY_PAGE_COPY.intro(LEGAL.operator, LEGAL.address)} /></p>
        <p>{PRIVACY_PAGE_COPY.scope}</p>
      </div>
      <nav aria-label={PRIVACY_PAGE_COPY.sections} className="flex flex-wrap gap-2">
        {PRIVACY_SECTIONS.map((s) => (
          <Button key={s.id} asChild variant="outline" size="sm" className="h-10">
            <Link href={`#${s.id}`}>{s.title}</Link>
          </Button>
        ))}
      </nav>
      {PRIVACY_SECTIONS.map((s) => (
        <Section key={s.id} id={s.id} title={s.title}>
          {s.blocks.map((b, i) => <Block key={i} block={b} />)}
          <Extra id={s.id} origin={origin} />
        </Section>
      ))}
    </div>
  );
}
