import { parseArgs } from "util";
import { dirname } from "node:path";
import { mkdir } from "node:fs/promises";
import { getDefaultChangelog, type Config } from "./mod.ts";

// ── ANSI colors (stderr TTY only) ────────────────────────────────────────────
const isTTY = process.stderr.isTTY ?? false;
const clr = {
	bold:   (s: string) => isTTY ? `\x1b[1m${s}\x1b[0m`  : s,
	dim:    (s: string) => isTTY ? `\x1b[2m${s}\x1b[0m`  : s,
	cyan:   (s: string) => isTTY ? `\x1b[36m${s}\x1b[0m` : s,
	green:  (s: string) => isTTY ? `\x1b[32m${s}\x1b[0m` : s,
	red:    (s: string) => isTTY ? `\x1b[31m${s}\x1b[0m` : s,
	yellow: (s: string) => isTTY ? `\x1b[33m${s}\x1b[0m` : s,
};

// ── Spinner ───────────────────────────────────────────────────────────────────
function spinner(msg: string) {
	if (!isTTY) return { stop(_ok: boolean, _final?: string) {} };
	const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
	let i = 0;
	process.stderr.write("\x1b[?25l"); // hide cursor
	const id = setInterval(() => {
		process.stderr.write(`\r${clr.cyan(frames[i++ % frames.length])} ${msg}`);
	}, 80);
	return {
		stop(ok: boolean, final?: string) {
			clearInterval(id);
			process.stderr.write("\r\x1b[K\x1b[?25h"); // clear line, show cursor
			if (final) process.stderr.write((ok ? clr.green("✓") : clr.red("✗")) + " " + final + "\n");
		},
	};
}

// ── Arg parsing ───────────────────────────────────────────────────────────────
const { values, positionals } = parseArgs({
	args: Bun.argv.slice(2),
	options: {
		help:                       { type: "boolean", short: "h" },
		output:                     { type: "string",  short: "o" },
		version:                    { type: "string",  short: "v" },
		name:                       { type: "string",  short: "n" },
		date:                       { type: "string",  short: "d" },
		append:                     { type: "boolean", short: "a" },
		auth:                       { type: "string" },
		"include-patterns":         { type: "string" },
		"exclude-patterns":         { type: "string" },
		"include-scopes":           { type: "string" },
		"exclude-scopes":           { type: "string" },
		"include-non-conventional": { type: "boolean" },
	},
	allowPositionals: true,
});

if (!positionals[0] || values.help) {
	const B = clr.bold, C = clr.cyan, D = clr.dim;
	console.log(`
${B("ghlog")} — Generate a changelog from GitHub commits

${B("Usage")}
  ${C("ghlog")} ${C("<owner/repo>")} ${D("[base_ref] [head_ref] [...options]")}

${B("Arguments")}
  ${C("base_ref")}  git ref for the base ${D("(default: latest tag or initial commit)")}
  ${C("head_ref")}  git ref for the head ${D("(default: latest commit)")}

${B("Options")}
  ${C("-h, --help")}                          show this help
  ${C("-o, --output")} ${D("<path>")}                changelog output ${D("(default: CHANGELOG.md)")}
  ${C("-v, --version")} ${D("<version>")}             release tag
  ${C("-n, --name")} ${D("<name>")}                   release name
  ${C("-d, --date")} ${D("<date>")}                   release date ${D("(default: today)")}
  ${C("-a, --append")}                        append to existing changelog
      ${C("--auth")} ${D("<token>")}                  GitHub access token ${D("(or GITHUB_TOKEN env)")}
      ${C("--include-patterns")} ${D("<patterns>")}   include commits matching regex ${D("(comma-separated)")}
      ${C("--exclude-patterns")} ${D("<patterns>")}   exclude commits matching regex ${D("(comma-separated)")}
      ${C("--include-scopes")} ${D("<scopes>")}       include only commits with these scopes
      ${C("--exclude-scopes")} ${D("<scopes>")}       exclude commits with these scopes
      ${C("--include-non-conventional")}      include non-conventional commits
`);
	process.exit(0);
}

if (values.auth) process.env.GITHUB_TOKEN = values.auth;

const parseList = (val: string | undefined) =>
	val ? val.split(",").map(s => s.trim()).filter(Boolean) : undefined;

const repo   = positionals[0];
const base   = positionals[1];
const head   = positionals[2];
const output = values.output ?? "CHANGELOG.md";
const tag    = values.version;
const name   = values.name;
const date   = values.date;
const append = values.append ?? false;

const includePatterns        = parseList(values["include-patterns"]);
const excludePatterns        = parseList(values["exclude-patterns"]);
const includeScopes          = parseList(values["include-scopes"]);
const excludeScopes          = parseList(values["exclude-scopes"]);
const includeNonConventional = values["include-non-conventional"] ?? false;

const config: Config | undefined =
	includePatterns || excludePatterns || includeScopes || excludeScopes || includeNonConventional
		? {
			categories: [],
			commits: { excludePatterns, excludeScopes, includeNonConventional, includePatterns, includeScopes },
			contributors: { exclude: [], includeBots: false },
		  }
		: undefined;

const spin = spinner(`Fetching commits for ${clr.bold(repo)}…`);

try {
	const changelog = await getDefaultChangelog({ base, head, name: repo }, { date, name, tag }, config);

	const parentDir = dirname(output);
	if (parentDir !== "." && parentDir !== "") {
		await mkdir(parentDir, { recursive: true }).catch(() => {});
	}

	const content = append
		? `${changelog}\n${await Bun.file(output).text().catch(() => "")}`
		: changelog;

	await Bun.write(output, content);

	spin.stop(true, `Written to ${clr.bold(output)}`);
} catch (error) {
	spin.stop(false, `${error instanceof Error ? error.message : String(error)}`);
	process.exit(1);
}
