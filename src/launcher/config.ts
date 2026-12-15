import { parse } from 'smol-toml';
import {
  accessSync,
  constants,
  lstatSync,
  readFileSync,
  openSync,
  closeSync,
  fstatSync,
  realpathSync,
  statSync,
} from 'node:fs';
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
} from 'node:path';
import { probe } from './process.js';
import defaultsText from './assets/routing.toml';
import { discoveryEnv, homeFor, redact, snapshot } from './environment.js';
import type { Environment } from './environment.js';
import type {
  AliasSpec,
  ExecutableName,
  LoadRoutingOptions,
  Routing,
  TaskRouting,
} from './types.js';
import { LauncherConfigError } from './types.js';
export { LauncherConfigError } from './types.js';
const fail = (message: string): never => {
  throw new LauncherConfigError(message);
};
type Table = Record<string, unknown>;
const isTable = (v: unknown): v is Table =>
  v !== null &&
  typeof v === 'object' &&
  !Array.isArray(v) &&
  !(v instanceof Date);
function table(v: unknown, where: string, keys?: readonly string[]): Table {
  if (!isTable(v)) return fail(`${where} must be a table`);
  for (const key of Object.keys(v))
    if (
      ['__proto__', 'prototype', 'constructor'].includes(key) ||
      (keys && !keys.includes(key))
    )
      fail(
        `${where}: unknown key ${/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(key) ? key : '[invalid]'}`,
      );
  return v;
}
export function duration(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
  if (typeof v === 'string') {
    const m = /^\s*(\d+(?:\.\d+)?)\s*([smhd]?)\s*$/.exec(v);
    if (m) {
      const n =
        Number(m[1]) * { '': 1, s: 1, m: 60, h: 3600, d: 86400 }[m[2]!]!;
      if (Number.isFinite(n)) return n;
    }
  }
  return fail('bad duration (use 90s, 45m, 2h)');
}
export const plainName = (s: unknown): s is string =>
  typeof s === 'string' &&
  /^[A-Za-z0-9][A-Za-z0-9._+-]*$/.test(s) &&
  s !== 'agent-run-shim';
export const CLIS = ['claude', 'codex', 'agy'] as const;
export const FAMILY = {
  claude:
    /^(?:claude-)?(fable|opus|sonnet)(?:-[a-z0-9.-]+)?(?:\[[0-9a-z]+\])?$/,
  codex: /^gpt-[0-9.]+-(sol|astra)(?:-[a-z0-9-]+)?$/,
  agy: /^gemini-4-(neon)(?:-[a-z0-9]+)*$/,
};
const execNames = [...CLIS, 'git', 'tmux', 'timeout'] as const;
function strings(v: unknown, key: string): asserts v is string[] {
  if (!Array.isArray(v) || !v.every((x) => typeof x === 'string'))
    fail(`${key} must be a list of strings`);
}
function extras(cli: string, flags: unknown): void {
  strings(flags, 'extra');
  for (let i = 0; i < flags.length; i++) {
    const flag = flags[i]!;
    if (cli === 'codex' && ['--json', '--ephemeral'].includes(flag)) continue;
    if (
      cli === 'codex' &&
      flag === '-c' &&
      /^(?:web_search|model_reasoning_effort)=[a-zA-Z0-9_-]+$/.test(
        flags[++i] || '',
      )
    )
      continue;
    const allowed =
      cli === 'claude'
        ? ['--allowedTools', '--disallowedTools', '--effort']
        : cli === 'agy'
          ? ['--effort', '--output-format']
          : [];
    if (
      !allowed.includes(flag) ||
      !flags[i + 1] ||
      flags[i + 1]!.startsWith('-')
    )
      fail('extra: forbidden or unknown switch');
    i++;
  }
}
export function checkLayer(
  value: unknown,
  source = 'routing',
  repo = false,
): Table {
  const cfg = table(value, source, [
    'alias',
    'task',
    'defaults',
    'limits',
    'shims',
    'privacy',
    'executables',
  ]);
  if (repo && cfg.executables !== undefined)
    fail(`${source}: executables are trusted-base only`);
  for (const [name, raw] of Object.entries(
    table(cfg.alias ?? {}, `${source} alias`),
  )) {
    if (!plainName(name) || [...CLIS, 'grok', 'opencode'].includes(name))
      fail(`${source}: invalid alias name`);
    const a = table(raw, `${source} alias`, ['cli', 'model']);
    if (a.cli !== undefined && !CLIS.includes(a.cli as never))
      fail(`${source}: cli not one of claude, codex, agy`);
    if (a.model !== undefined && typeof a.model !== 'string')
      fail(`${source}: model must be a string`);
  }
  for (const [name, raw] of Object.entries(
    table(cfg.task ?? {}, `${source} task`),
  )) {
    if (!plainName(name)) fail(`${source}: invalid task name`);
    const t = table(raw, `${source} task`, [
      'order',
      'rotate',
      'seats',
      'extra',
      'timeout',
      'stall',
      'effort',
      'skip_permissions',
      'avoid_writer',
      'failover',
    ]);
    for (const key of ['order', 'rotate'])
      if (t[key] !== undefined) strings(t[key], `${source} ${key}`);
    for (const key of ['timeout', 'stall'])
      if (t[key] !== undefined && duration(t[key]) <= 0)
        fail(`${source}: ${key} must be positive`);
    for (const key of ['skip_permissions', 'avoid_writer', 'failover'])
      if (t[key] !== undefined && typeof t[key] !== 'boolean')
        fail(`${source}: ${key} must be boolean`);
    if (
      t.effort !== undefined &&
      (typeof t.effort !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(t.effort))
    )
      fail(`${source}: invalid effort`);
    for (const alias of Object.values(
      table(t.seats ?? {}, `${source} seats`, ['opus', 'sol', 'agy']),
    ))
      if (typeof alias !== 'string') fail(`${source}: invalid seat`);
    for (const flags of Object.values(table(t.extra ?? {}, `${source} extra`)))
      strings(flags, `${source} extra`);
  }
  const d = table(cfg.defaults ?? {}, `${source} defaults`, [
    'timeout',
    'stall',
    'heartbeat',
    'reset_guess',
    'test_timeout',
    'claude_stream',
    'prompt_footer',
  ]);
  for (const key of ['timeout', 'stall', 'heartbeat', 'reset_guess'])
    if (d[key] !== undefined && duration(d[key]) <= 0)
      fail(`${source}: ${key} must be positive`);
  if (
    d.test_timeout !== undefined &&
    (typeof d.test_timeout !== 'number' ||
      !Number.isFinite(d.test_timeout) ||
      d.test_timeout < 1)
  )
    fail(`${source}: test_timeout must be at least 1`);
  if (d.claude_stream !== undefined && typeof d.claude_stream !== 'boolean')
    fail(`${source}: claude_stream must be boolean`);
  if (d.prompt_footer !== undefined && typeof d.prompt_footer !== 'string')
    fail(`${source}: prompt_footer must be text`);
  for (const rx of Object.values(
    table(cfg.limits ?? {}, `${source} limits`, CLIS),
  )) {
    if (typeof rx !== 'string') fail(`${source}: bad regex`);
    try {
      new RegExp(rx as string, 'i');
    } catch {
      fail(`${source}: bad regex`);
    }
  }
  const shims = table(cfg.shims ?? {}, `${source} shims`, [
    'commands',
    'wrap_all',
  ]);
  for (const key of ['commands', 'wrap_all'])
    if (shims[key] !== undefined) {
      strings(shims[key], `${source} ${key}`);
      if (!(shims[key] as string[]).every(plainName))
        fail(`${source}: shim must be a plain command name`);
    }
  const privacy = table(cfg.privacy ?? {}, `${source} privacy`, ['allow']);
  if (privacy.allow !== undefined)
    strings(privacy.allow, `${source} privacy allow`);
  for (const ref of Object.values(
    table(cfg.executables ?? {}, `${source} executables`, execNames),
  ))
    validateExecutableRef(ref);
  return cfg;
}
export function mergeConfig(base: Table, over: Table): Table {
  const out = structuredClone(base);
  for (const section of ['alias', 'task'])
    for (const [name, raw] of Object.entries((over[section] ?? {}) as Table)) {
      const group = (out[section] ??= {}) as Table;
      if (!Object.hasOwn(group, name)) group[name] = {};
      const target = group[name] as Table;
      for (const [key, value] of Object.entries(raw as Table))
        target[key] =
          isTable(value) && isTable(target[key])
            ? { ...target[key], ...value }
            : value;
    }
  for (const section of [
    'defaults',
    'limits',
    'shims',
    'privacy',
    'executables',
  ])
    out[section] = { ...(out[section] as Table), ...(over[section] as Table) };
  return out;
}
export function validateConfig(raw: unknown): Routing {
  const cfg = checkLayer(raw);
  const aliases = (cfg.alias ?? {}) as Record<string, AliasSpec>;
  if (!Object.keys(aliases).length) fail('routing config has no aliases');
  for (const a of Object.values(aliases))
    if (!a.cli || !a.model || !FAMILY[a.cli].test(a.model))
      fail('model must run through its own CLI');
  for (const [name, t] of Object.entries(
    (cfg.task ?? {}) as Record<string, TaskRouting>,
  )) {
    if (name === 'review' && !Object.keys(t.seats ?? {}).length)
      fail('review needs fixed seats');
    const refs = [
      ...(t.order ?? []),
      ...(t.rotate ?? []),
      ...Object.values(t.seats ?? {}),
      ...Object.keys(t.extra ?? {}),
    ];
    for (const ref of refs)
      if (!Object.hasOwn(aliases, ref)) fail('task: unknown alias');
    if (!t.order?.length && !Object.keys(t.seats ?? {}).length)
      fail('task needs order or seats');
    for (const alias of t.rotate ?? [])
      if (!t.order?.includes(alias))
        fail('rotate must be inside order; set rotate = []');
    for (const [seat, alias] of Object.entries(t.seats ?? {})) {
      const a = aliases[alias]!;
      const cli = { opus: 'claude', sol: 'codex', agy: 'agy' }[seat];
      if (a.cli !== cli) fail('seat must use its own family');
      if (
        FAMILY[a.cli].exec(a.model)?.[1] !==
        { opus: 'opus', sol: 'sol', agy: 'neon' }[seat]
      )
        fail('seat must run its own model');
    }
    for (const [alias, flags] of Object.entries(t.extra ?? {}))
      extras(aliases[alias]!.cli, flags);
  }
  for (const token of ((cfg.privacy as Table | undefined)?.allow ??
    []) as string[])
    if (
      token !== 'none' &&
      !CLIS.includes(token as never) &&
      !Object.hasOwn(aliases, token)
    )
      fail('privacy: unknown token');
  return {
    ...cfg,
    defaults: cfg.defaults ?? {},
    task: cfg.task ?? {},
  } as unknown as Routing;
}
export function parseRouting(text: string, source = 'routing'): Table {
  try {
    return checkLayer(parse(text), source);
  } catch (error) {
    if (error instanceof LauncherConfigError) throw error;
    return fail(`${source}: invalid TOML`);
  }
}
export function validateExecutableRef(ref: unknown): asserts ref is string {
  if (
    typeof ref !== 'string' ||
    !ref ||
    Array.from(ref).some(
      (c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127,
    ) ||
    (!isAbsolute(ref) && (ref.includes('/') || /\s/.test(ref))) ||
    /^(?:grok|opencode)/i.test(basename(ref))
  )
    fail('invalid or forbidden executable');
}
export function resolveExecutable(
  name: ExecutableName,
  cfg: Routing | undefined,
  env: Environment,
): string | undefined {
  const ref =
    env[`AGENT_RUN_${name.toUpperCase()}_PATH`] ||
    cfg?.executables?.[name] ||
    name;
  validateExecutableRef(ref);
  const paths = isAbsolute(ref)
    ? [ref]
    : (env.PATH || '')
        .split(':')
        .filter(Boolean)
        .map((d) => resolve(d, ref));
  for (const path of paths) {
    try {
      accessSync(path, constants.X_OK);
      if (!statSync(path).isFile()) continue;
      validateExecutableRef(realpathSync(path));
      return path;
    } catch (error) {
      if (error instanceof LauncherConfigError) throw error;
    }
  }
  return undefined;
}
export const contained = (root: string, path: string): boolean => {
  const rel = relative(root, path);
  return (
    rel === '' || (!rel.startsWith('../') && rel !== '..' && !isAbsolute(rel))
  );
};
export async function repoRoot(
  repo: string,
  env: Environment,
  cfg?: Routing,
  signal?: AbortSignal,
): Promise<string> {
  const git = resolveExecutable('git', cfg, env);
  if (!git) return fail('git discovery unavailable');
  try {
    const res = await probe(
      [git, '-C', repo, 'rev-parse', '--show-toplevel'],
      repo,
      discoveryEnv(env),
      20,
      signal,
    );
    if (res.code !== 0) throw { stderr: res.stderr };
    const root = realpathSync(res.stdout.trim());
    if (!contained(root, repo)) fail('git root does not contain repo');
    return root;
  } catch (error) {
    if (
      !(error instanceof LauncherConfigError) &&
      typeof error === 'object' &&
      error &&
      'stderr' in error &&
      typeof error.stderr === 'string' &&
      error.stderr.includes('not a git repository')
    ) {
      let path = repo;
      while (true) {
        accessSync(path, constants.R_OK | constants.X_OK);
        if (configExists(join(path, '.git'))) fail('ambiguous git discovery');
        const parent = dirname(path);
        if (parent === path) return repo;
        path = parent;
      }
    }
    return fail('git root discovery failed');
  }
}
interface Ceiling {
  readonly allow: readonly string[];
  readonly aliases: Routing['alias'];
}
const policies = new WeakMap<Routing, readonly Ceiling[]>();
export const ceilingsFor = (cfg: Routing): readonly Ceiling[] =>
  policies.get(cfg) ?? [];
function configExists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw new LauncherConfigError('cannot inspect routing file');
  }
}
async function loadRoutingUnchecked(
  options: LoadRoutingOptions,
): Promise<Routing> {
  const env = snapshot(options.environment);
  const repo = realpathSync(resolve(options.repo));
  const explicit = options.routingPath || env.AGENT_RUN_ROUTING;
  const choices = [
    join(
      env.XDG_CONFIG_HOME || join(homeFor(env), '.config'),
      'spark-agents/routing.toml',
    ),
    join(homeFor(env), '.config/spark-agents/routing.toml'),
  ];
  const basePath = explicit
    ? resolve(explicit)
    : choices.find((p) => configExists(p));
  const read = (path: string): Table => {
    try {
      const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
      try {
        if (!fstatSync(fd).isFile()) return fail('invalid routing file');
        return parseRouting(readFileSync(fd, 'utf8'), redact(path, env));
      } finally {
        closeSync(fd);
      }
    } catch (error) {
      if (error instanceof LauncherConfigError) throw error;
      return fail('cannot read routing file');
    }
  };
  let raw = basePath ? read(basePath) : parseRouting(defaultsText);
  let cfg = validateConfig(raw);
  const root = await repoRoot(repo, env, cfg, options.signal);
  const ceilings: Ceiling[] = [];
  const retain = (): void => {
    if (cfg.privacy?.allow)
      ceilings.push({ allow: cfg.privacy.allow, aliases: cfg.alias });
  };
  retain();
  for (const dir of [...new Set([root, repo])]) {
    const path = join(dir, '.agents/routing.toml');
    if (!configExists(path)) continue;
    const layer = read(path);
    checkLayer(layer, redact(path, env), true);
    raw = mergeConfig(raw, layer);
    cfg = validateConfig(raw);
    retain();
  }
  if (ceilings.length) {
    const allow = ceilings[0]!.allow.filter((x) =>
      ceilings.every((p) => p.allow.includes(x)),
    );
    cfg = {
      ...cfg,
      privacy: {
        allow:
          ceilings.some((p) => p.allow.includes('none')) || !allow.length
            ? ['none']
            : allow,
      },
    };
  }
  for (const [name, a] of Object.entries(cfg.alias))
    if (redact(name, env) !== name || redact(a.model, env) !== a.model)
      fail('invalid routing identifier');
  policies.set(cfg, ceilings);
  return cfg;
}

export async function loadRouting(
  options: LoadRoutingOptions,
): Promise<Routing> {
  try {
    return await loadRoutingUnchecked(options);
  } catch (error) {
    if (error instanceof LauncherConfigError)
      throw new LauncherConfigError(
        redact(error.message, snapshot(options.environment)),
      );
    throw new LauncherConfigError('cannot load routing');
  }
}
