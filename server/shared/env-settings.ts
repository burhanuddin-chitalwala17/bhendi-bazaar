import { z } from "zod";

/**
 * A domain's declared settings (programme Q46): each a name, a Zod schema carrying its type and
 * bounds, and a coded default, read from the environment variable of the same name when set and
 * never from a request. The platform configuration (programme Q8) becomes a source behind this.
 */
export interface Setting<T> {
  schema: z.ZodType<T>;
  fallback: T;
}

export type SettingValues<L extends Record<string, Setting<unknown>>> = {
  [K in keyof L]: L[K] extends Setting<infer T> ? T : never;
};

/** Whole paise or counts within bounds, from an environment string. */
export function intSetting(fallback: number, min: number, max: number): Setting<number> {
  return { schema: z.coerce.number().int().min(min).max(max), fallback };
}

export function switchSetting(fallback: boolean): Setting<boolean> {
  return {
    schema: z.string().transform((v) => v.toLowerCase()).pipe(z.enum(["true", "false", "on", "off", "1", "0"])).transform((v) => ["true", "on", "1"].includes(v)),
    fallback,
  };
}

/** Every value, or a throw naming each variable that is set but out of bounds: a bad limit never runs quietly. */
export function readSettings<L extends Record<string, Setting<unknown>>>(
  list: L,
  env: Record<string, string | undefined> = process.env,
): SettingValues<L> {
  const values: Record<string, unknown> = {};
  const wrong: string[] = [];
  for (const [name, setting] of Object.entries(list)) {
    const raw = env[name]?.trim();
    if (!raw) {
      values[name] = setting.fallback;
      continue;
    }
    const parsed = setting.schema.safeParse(raw);
    if (parsed.success) values[name] = parsed.data;
    else wrong.push(`${name}="${raw}"`);
  }
  if (wrong.length > 0) throw new Error(`Settings out of bounds: ${wrong.join(", ")}`);
  return values as SettingValues<L>;
}
