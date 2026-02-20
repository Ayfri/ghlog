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
function showHelp() {
	const B = clr.bold, C = clr.cyan, D = clr.dim;
	console.log(`
${B("ghlog")} - Generate a changelog from GitHub commits

${B("Usage")}
  ${C("ghlog")} ${C("<owner/repo>")} ${D("[base_ref] [head_ref] [...options]")}

${B("Arguments")}
  ${C("base_ref")}  git ref for the base ${D("(default: latest tag or initial commit)")}
  ${C("head_ref")}  git ref for the head ${D("(default: latest commit)")}

${B("Options")}
  ${C("-h, --help")}                          show this help
  ${C("-o, --output")} ${D("<path>")}                 changelog output ${D("(default: CHANGELOG.md)")}
  ${C("-v, --version")} ${D("<version>")}             release tag
  ${C("-n, --name")} ${D("<name>")}                   release name
  ${C("-d, --date")} ${D("<date>")}                   release date ${D("(default: today)")}
  ${C("-a, --append")}                        append to existing changelog
      ${C("--auth")} ${D("<token>")}                  GitHub access token ${D("(or GITHUB_TOKEN env)")}

  ${B("Filtering (content):")}
      ${C("--include-types")} ${D("<types>")}          include only commits with these types ${D("(comma-separated)")}
                                           ${D("e.g. --include-types \"feat,fix\"  (only features & fixes)")}
      ${C("--exclude-types")} ${D("<types>")}          exclude commits with these types
                                           ${D("e.g. --exclude-types \"chore,test,style,docs\"  (skip chores)")}
      ${C("--include-scopes")} ${D("<scopes>")}       include only commits with these scopes ${D("(comma-separated)")}
                                           ${D("e.g. --include-scopes \"api,core\"  (only api and core scoped)")}
      ${C("--exclude-scopes")} ${D("<scopes>")}       exclude commits with these scopes
                                           ${D("e.g. --exclude-scopes \"deps,ci\"  (skip dependency/ci)")}
      ${C("--include-patterns")} ${D("<patterns>")}   include commits matching regex ${D("(comma-separated)")}
      ${C("--exclude-patterns")} ${D("<patterns>")}   exclude commits matching regex
                                           ${D("e.g. --exclude-patterns \"Increase project version to\"  (skip version bumps)")}
      ${C("--include-non-conventional")}      include non-conventional commits

  ${B("Filtering (contributors):")}
      ${C("--skip-authors")} ${D("<authors>")}        exclude these authors from contributors ${D("(comma-separated @logins)")}
                                           ${D("e.g. --skip-authors \"@dependabot[bot],@renovate[bot]\"  (skip bots)")}

  ${B("Output format:")}
      ${C("--no-categories")}                 flat list of all commits, no category grouping
      ${C("--no-contributors")}              hide contributors section
`);
}

const validFlags = new Set([
	"help", "h",
	"output", "o",
	"version", "v",
	"name", "n",
	"date", "d",
	"append", "a",
	"auth",
	"include-patterns",
	"exclude-patterns",
	"include-types",
	"exclude-types",
	"include-scopes",
	"exclude-scopes",
	"include-non-conventional",
	"skip-authors",
	"no-categories",
	"no-contributors",
]);

// Simple Levenshtein distance for fuzzy matching
function levenshteinDistance(a: string, b: string): number {
	const matrix: number[][] = [];
	for (let i = 0; i <= b.length; i++) matrix[i] = [i];
	for (let j = 0; j <= a.length; j++) matrix[0][j] = j;
	for (let i = 1; i <= b.length; i++) {
		for (let j = 1; j <= a.length; j++) {
			if (b.charAt(i - 1) === a.charAt(j - 1)) {
				matrix[i][j] = matrix[i - 1][j - 1];
			} else {
				matrix[i][j] = Math.min(
					matrix[i - 1][j - 1] + 1,
					matrix[i][j - 1] + 1,
					matrix[i - 1][j] + 1
				);
			}
		}
	}
	return matrix[b.length][a.length];
}

// Validate flags in argv
const argv = Bun.argv.slice(2);
for (const arg of argv) {
	if (arg.startsWith("--")) {
		const flagName = arg.slice(2).split("=")[0];
		if (!validFlags.has(flagName)) {
			const suggestions = Array.from(validFlags)
				.filter(f => f.length > 1) // Skip single-letter shorts
				.map(f => ({ flag: f, distance: levenshteinDistance(flagName, f) }))
				.sort((a, b) => a.distance - b.distance)
				.slice(0, 2);

			let error = `${clr.red("✗")} Unknown flag: ${clr.bold(`--${flagName}`)}`;
			if (suggestions.length > 0 && suggestions[0].distance <= 3) {
				error += `\n  Did you mean: ${suggestions.map(s => clr.cyan(`--${s.flag}`)).join(" or ")}?`;
			}
			console.error(error);
			console.error(""); // Empty line
			showHelp();
			process.exit(1);
		}
	}
}

const { values, positionals } = (() => {
	try {
		return parseArgs({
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
				"include-types":            { type: "string" },
				"exclude-types":            { type: "string" },
				"include-scopes":           { type: "string" },
				"exclude-scopes":           { type: "string" },
				"include-non-conventional": { type: "boolean" },
				"skip-authors":             { type: "string" },
				"no-categories":            { type: "boolean" },
				"no-contributors":          { type: "boolean" },
			},
			allowPositionals: true,
		});
	} catch (e) {
		const err = e instanceof Error ? e.message : String(e);
		console.error(`${clr.red("✗")} ${err}`);
		console.error(""); // Empty line
		showHelp();
		process.exit(1);
	}
})();

if (!positionals[0] || values.help) {
	showHelp();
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
const includeTypes           = parseList(values["include-types"]);
const excludeTypes           = parseList(values["exclude-types"]);
const includeScopes          = parseList(values["include-scopes"]);
const excludeScopes          = parseList(values["exclude-scopes"]);
const includeNonConventional = values["include-non-conventional"] ?? false;
const skipAuthors            = parseList(values["skip-authors"]);
const noCategories           = values["no-categories"] ?? false;
const noContributors         = values["no-contributors"] ?? false;

// Normalize skipAuthors to always include @
const normalizeAuthor = (author: string) => author.startsWith("@") ? author : `@${author}`;
const skipAuthorsNormalized = skipAuthors?.map(normalizeAuthor);

const config: Config | undefined =
	includePatterns || excludePatterns || includeTypes || excludeTypes || includeScopes || excludeScopes || includeNonConventional || skipAuthors || noCategories
		? {
			commits: { excludePatterns, excludeScopes, excludeTypes, includeNonConventional, includePatterns, includeScopes, includeTypes },
			contributors: { exclude: skipAuthorsNormalized ?? [], includeBots: false },
			noCategories,
		  } as Config
		: undefined;

const spin = spinner(`Fetching commits for ${clr.bold(repo)}…`);

try {
	const changelog = await getDefaultChangelog({ base, head, name: repo }, { date, name, tag, hideContributors: noContributors }, config);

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
