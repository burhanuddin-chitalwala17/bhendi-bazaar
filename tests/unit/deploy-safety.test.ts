/**
 * Deploy safety (docs/GTM-READINESS.md B2, B8). The workflows hold every production credential,
 * so what a step can see, which code it runs, and the order things ship in are checked here
 * rather than trusted to review.
 */
import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { check } from "../../scripts/audit-prod.mjs";

const ROOT = resolve(__dirname, "../..");
const WORKFLOWS = join(ROOT, ".github/workflows");
const workflowFiles = readdirSync(WORKFLOWS).filter((f) => /\.ya?ml$/.test(f));
const workflows = workflowFiles.map((f) => ({ file: f, text: readFileSync(join(WORKFLOWS, f), "utf8") }));
const ci = readFileSync(join(WORKFLOWS, "ci.yml"), "utf8");
const staging = readFileSync(join(WORKFLOWS, "staging-worker.yml"), "utf8");

/** Lines that are not comments, so a comment explaining the rule does not trip it. */
const code = (text: string) => text.split("\n").filter((l) => !/^\s*#/.test(l));

describe("workflows", () => {
  it("finds the workflows at all", () => {
    expect(workflowFiles).toEqual(expect.arrayContaining(["ci.yml", "staging-worker.yml"]));
  });

  it("never hands a step every secret", () => {
    const offenders = workflows.flatMap(({ file, text }) =>
      code(text).filter((l) => /toJSON\(\s*secrets\s*\)/.test(l)).map((l) => `${file}: ${l.trim()}`),
    );
    expect(offenders).toEqual([]);
  });

  it("pins every action to a commit SHA", () => {
    const uses = workflows.flatMap(({ file, text }) =>
      code(text).flatMap((l) => {
        const m = l.match(/^\s*-?\s*uses:\s*(\S+)/);
        return m ? [`${file}: ${m[1]}`] : [];
      }),
    );
    expect(uses.length).toBeGreaterThan(5);
    expect(uses.filter((u) => !/@[0-9a-f]{40}$/.test(u))).toEqual([]);
  });

  it("migrates before it restarts the website, and only main restarts it", () => {
    const job = ci.slice(ci.indexOf("\n  deploy:"), ci.indexOf("\n  deploy-worker:"));
    const migrate = job.indexOf("npx prisma migrate deploy");
    const restart = job.indexOf("- name: Restart the website");
    expect(migrate).toBeGreaterThan(-1);
    expect(restart).toBeGreaterThan(migrate);
    expect(job.slice(restart)).toMatch(/^\s+if: github\.ref_name == 'main'$/m);
  });

  describe("web-image", () => {
    const job = ci.slice(ci.indexOf("\n  web-image:"), ci.indexOf("\n  e2e:"));
    const step = (name: string) => {
      const start = job.indexOf(`- name: ${name}`);
      const next = job.indexOf("- name:", start + 1);
      return job.slice(start, next === -1 ? undefined : next);
    };
    const builds = [
      { step: step("Build and push the production image"), branch: "main", db: "WORKER_ENV_DATABASE_URL" },
      { step: step("Build and push the staging image"), branch: "develop", db: "WORKER_STAGING_ENV_DATABASE_URL" },
    ];

    it.each(builds)("builds $branch's image with its own database URL as a secret, never a build argument", (b) => {
      expect(b.step).toMatch(new RegExp(`^\\s+if: github\\.ref_name == '${b.branch}'$`, "m"));
      expect(b.step).toMatch(new RegExp(`^\\s+database_url=\\$\\{\\{ secrets\\.${b.db} \\}\\}$`, "m"));
      const args = b.step.slice(b.step.indexOf("build-args:"), b.step.indexOf("secrets:", b.step.indexOf("build-args:")));
      expect(args).toContain("NEXT_PUBLIC_APP_URL=");
      expect(args).not.toMatch(/DATABASE_URL/);
    });

    it("never lets search engines index the staging site", () => {
      expect(builds[1].step).toMatch(/^\s+BLOCK_CRAWLERS=1$/m);
    });
  });

  it("is read-only by default", () => {
    for (const { text } of workflows) expect(text).toMatch(/^permissions:\n\s+contents: read$/m);
  });

  it("deploys only after the browser journeys pass on the same commit", () => {
    const job = ci.slice(ci.indexOf("\n  deploy:"), ci.indexOf("\n  deploy-worker:"));
    expect(job).toMatch(/^\s+needs: \[[^\]]*(?:^|[\s,[])e2e(?=[\s,\]])[^\]]*\]/m);
    const e2e = ci.slice(ci.indexOf("\n  e2e:"), ci.indexOf("\n  deploy:"));
    expect(e2e).not.toMatch(/^\s{4}if:/m);
    expect(e2e).toMatch(/run: npx playwright test\s*$/m);
  });

  it("starts the worker only after the web deploy has migrated the schema", () => {
    const job = ci.slice(ci.indexOf("\n  deploy-worker:"));
    expect(job).toMatch(/^\s+needs: \[[^\]]*(?:^|[\s,[])deploy(?=[\s,\]])[^\]]*\]/m);
  });

  it("names every variable in .env.example's worker section for both workers", () => {
    const example = readFileSync(join(ROOT, ".env.example"), "utf8");
    const names = example
      .slice(example.indexOf("# 3. WORKER"), example.indexOf("# 4. OPS"))
      .split("\n")
      .map((l) => l.match(/^#\s*([A-Z][A-Z0-9_]*)=/)?.[1])
      .filter((n): n is string => Boolean(n));
    expect(names.length).toBeGreaterThan(20);
    for (const n of names) {
      expect(ci).toContain(`WORKER_ENV_${n}: \${{ secrets.WORKER_ENV_${n} }}`);
      expect(staging).toContain(`WORKER_STAGING_ENV_${n}: \${{ secrets.WORKER_STAGING_ENV_${n} }}`);
    }
    // And nothing beyond it, so the example stays the one list.
    const passed = (text: string, prefix: string) =>
      [...text.matchAll(new RegExp(`^\\s+${prefix}([A-Z0-9_]+): \\$\\{\\{ secrets\\.`, "gm"))]
        .map((m) => m[1])
        .filter((n) => n !== "FILE");
    expect(passed(ci, "WORKER_ENV_").sort()).toEqual([...names].sort());
    expect(passed(staging, "WORKER_STAGING_ENV_").sort()).toEqual([...names].sort());
  });
});

describe("dependencies", () => {
  const atLeast = (version: string, floor: [number, number, number]) => {
    const parts = version.split("-")[0].split(".").map(Number);
    for (let i = 0; i < 3; i++) if (parts[i] !== floor[i]) return parts[i] > floor[i];
    return true;
  };
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"));

  // GHSA-2464-fhr4-w9xw (RCE via Image Optimization) is fixed in 16.4.1; GHSA-pc58-hwjq-p385
  // (cross-client response injection when self-hosted) in 16.4.5.
  it("locks next past the critical advisories, pinned exactly, with its lint config alongside", () => {
    const locked = lock.packages["node_modules/next"].version;
    expect(atLeast(locked, [16, 4, 5])).toBe(true);
    expect(pkg.dependencies.next).toBe(locked);
    expect(pkg.devDependencies["eslint-config-next"]).toBe(locked);
  });

  it("blocks CI on a high or critical advisory in production dependencies", () => {
    const test = ci.slice(ci.indexOf("\n  test:"), ci.indexOf("\n  e2e:"));
    const start = test.indexOf("- name: Audit production dependencies");
    expect(start).toBeGreaterThan(-1);
    const step = test.slice(start, test.indexOf("- name:", start + 1));
    expect(step).toMatch(/^\s+run: node scripts\/audit-prod\.mjs\s*$/m);
    expect(step).not.toMatch(/continue-on-error/);
  });

  describe("scripts/audit-prod.mjs", () => {
    const advisory = (severity: string, id = "GHSA-aaaa-bbbb-cccc") => ({
      pkg: { via: [{ severity, title: "t", source: 1, url: `https://github.com/advisories/${id}` }] },
    });
    const today = "2026-10-31";

    it("refuses an unlisted high or critical advisory and lets a moderate one through", () => {
      expect(check(advisory("high"), {}, today)).toHaveLength(1);
      expect(check(advisory("critical"), {}, today)).toHaveLength(1);
      expect(check(advisory("moderate"), {}, today)).toEqual([]);
    });

    it("accepts a listed one only with a reason and an unexpired date", () => {
      const ok = { "GHSA-aaaa-bbbb-cccc": { reason: "no fix released", expires: "2026-11-30" } };
      expect(check(advisory("high"), ok, today)).toEqual([]);
      expect(check(advisory("high"), { "GHSA-aaaa-bbbb-cccc": { reason: "", expires: "2026-11-30" } }, today)).toHaveLength(1);
      expect(check(advisory("high"), { "GHSA-aaaa-bbbb-cccc": { reason: "x", expires: "2026-10-01" } }, today)).toHaveLength(1);
    });

    it("refuses an entry that no longer matches anything, so the list only shrinks", () => {
      const stale = { "GHSA-zzzz-zzzz-zzzz": { reason: "x", expires: "2026-11-30" } };
      expect(check({}, stale, today)).toHaveLength(1);
    });
  });
});

describe("database backup", () => {
  const backup = readFileSync(join(WORKFLOWS, "db-backup.yml"), "utf8");

  it("runs every night and can fail", () => {
    expect(backup).toMatch(/^\s+- cron: "\d+ \d+ \* \* \*"/m);
    expect(backup).not.toMatch(/continue-on-error/);
    expect(backup).toMatch(/run: bash scripts\/backup\/db-backup\.sh\s*$/m);
  });

  it("encrypts to a public key and never holds the private one", () => {
    expect(backup).toContain("BACKUP_AGE_RECIPIENT: ${{ secrets.BACKUP_AGE_RECIPIENT }}");
    expect(backup).not.toMatch(/BACKUP_AGE_IDENTITY/);
  });

  it("the drill restores only onto this machine, judged by the parsed host", () => {
    const drill = (url: string) =>
      spawnSync("bash", [join(ROOT, "scripts/backup/db-restore-drill.sh"), "a", "b"], {
        env: { PATH: process.env.PATH ?? "", NODE_ENV: "test", BACKUP_AGE_IDENTITY: "x", DRILL_DATABASE_URL: url },
        encoding: "utf8",
      });
    for (const url of [
      "postgresql://u:p@db.prisma.io:5432/postgres?application_name=localhost",
      "postgresql://localhost:p@db.prisma.io/x",
      "postgresql://u:p@localhost.attacker.example/x",
    ]) {
      const run = drill(url);
      expect(run.status).not.toBe(0);
      expect(run.stdout + run.stderr).toMatch(/not this machine\. Refusing to restore/);
    }
  });

  it("dumps and counts from one snapshot, and encrypts the counts too", () => {
    const script = readFileSync(join(ROOT, "scripts/backup/db-backup.sh"), "utf8");
    expect(script).toMatch(/pg_dump --snapshot="\$snapshot"/);
    expect(script).toMatch(/REPEATABLE READ READ ONLY; SELECT pg_export_snapshot\(\)/);
    expect(script).toMatch(/\| age --encrypt -r "\$BACKUP_AGE_RECIPIENT" -o "\$counts\.partial"/);
  });

  it("refuses to call an empty run a backup", () => {
    const script = readFileSync(join(ROOT, "scripts/backup/db-backup.sh"), "utf8");
    expect(script).toMatch(/: "\$\{BACKUP_DATABASE_URL:\?/);
    expect(script).toMatch(/refusing to call that a backup/);
    expect(script).toMatch(/pg_dump [^|]*\|\s*age --encrypt/);
  });
});

describe("infra/web/deploy.sh", () => {
  const script = code(readFileSync(join(ROOT, "infra/web/deploy.sh"), "utf8")).join("\n");
  const at = (needle: string) => {
    const i = script.indexOf(needle);
    expect(i, needle).toBeGreaterThan(-1);
    return i;
  };

  it("is what the deploy job runs", () => {
    expect(ci).toMatch(/bash \/opt\/web\/deploy\.sh '\$\{IMAGE\}:\$\{\{ github\.sha \}\}'/);
  });

  it("moves traffic only once the new slot is healthy, and stops the old one only after", () => {
    const start = at('slot "$next" up -d');
    const health = at('if ! healthy "$WEB_PORT"');
    const assets = at("docker cp");
    const switched = at('route "$WEB_PORT"');
    const stop = at('slot "$live" down');
    expect([start, health, assets, switched, stop]).toEqual([start, health, assets, switched, stop].sort((a, b) => a - b));
  });

  it("removes a release that never became healthy without touching the live slot", () => {
    const failed = script.slice(at('if ! healthy "$WEB_PORT"'), at("docker cp"));
    expect(failed).toContain('slot "$next" down');
    expect(failed).toContain("exit 1");
    expect(failed).not.toContain("$live\" down");
  });
});

describe("staging-worker.yml", () => {
  it("starts and stops the staging site with its worker", () => {
    expect(staging).toMatch(/docker compose -p web-staging up -d/);
    // The down branch, and the timer that stops both.
    expect(staging.match(/docker compose -p web-staging down/g)?.length).toBe(2);
  });

  it("refuses to start the staging site on production's database", () => {
    const body = code(staging).join("\n");
    const check = body.indexOf('[ "$(db /opt/web-staging/.env)" != "$(db /opt/web/.env');
    expect(check).toBeGreaterThan(-1);
    expect(body.indexOf("docker compose -p web-staging up")).toBeGreaterThan(check);
  });
});

describe("vercel.json", () => {
  it("runs functions in Mumbai, beside the database", () => {
    const config = JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8"));
    expect(config.regions).toEqual(["bom1"]);
  });
});

describe("infra/worker/compose-env.sh", () => {
  const run = (env: Record<string, string>, prefix = "WORKER_ENV_") =>
    spawnSync("bash", [join(ROOT, "infra/worker/compose-env.sh"), prefix], {
      env: { PATH: process.env.PATH ?? "", NODE_ENV: "test", ...env },
      encoding: "utf8",
    });

  it("writes each named variable over the base file, skipping unset secrets", () => {
    const out = run({
      BASE_ENV_FILE: "DATABASE_URL=old\nAPP_ENV=production",
      WORKER_ENV_DATABASE_URL: "new",
      WORKER_ENV_CREDENTIAL_KEYS: "k=1",
      WORKER_ENV_RESEND_API_KEY: "",
      WORKER_ENV_FILE: "not a variable",
      WORKER_STAGING_ENV_DATABASE_URL: "staging",
    });
    expect(out.status).toBe(0);
    expect(out.stdout.trim().split("\n").sort()).toEqual(["APP_ENV=production", "CREDENTIAL_KEYS=k=1", "DATABASE_URL=new"]);
  });

  it("leaves the base file whole when a value carries regex characters", () => {
    const out = run({ BASE_ENV_FILE: "APP_ENV=production", WORKER_ENV_KEY: "line one\nmatch(this" });
    expect(out.stdout).toContain("APP_ENV=production");
  });

  it("keeps the staging prefix apart from production", () => {
    const out = run({ WORKER_ENV_DATABASE_URL: "prod", WORKER_STAGING_ENV_DATABASE_URL: "dev" }, "WORKER_STAGING_ENV_");
    expect(out.stdout.trim()).toBe("DATABASE_URL=dev");
  });

  it("exits cleanly with nothing set, so the caller's own DATABASE_URL error is the one shown", () => {
    const out = run({});
    expect(out.status).toBe(0);
    expect(out.stdout).toBe("");
  });
});
