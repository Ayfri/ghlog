import { parseArgs } from "./src/deps.ts";
import { getDefaultChangelog, type Config } from "./mod.ts";
import { dirname } from "jsr:@std/path@1.0.9";

const args = parseArgs(Deno.args);

if (!args._[0] || args.h || args.help) {
	console.log(`
ghlog - Generate release notes based on GitHub commits

Usage:
	ghlog <owner/repo> [base_ref] [head_ref] [ ...options ]

Arguments:
	base_ref - git ref to newest commit. (default: last tag or initial commit)
	head_ref - git ref to oldest commit. (default: the latest commit)

Options:
	-h, --help                      - this help menu
	-o, --output         <path>     - location of changelog output (default: CHANGELOG.md)
	-v, --version        <version>  - release tag
	-n, --name           <name>     - release name
	-d, --date           <date>     - release date
	-a, --append                    - append to existing changelog
	    --auth           <token>    - GitHub access token
	    --include-patterns <patterns> - include commits matching these regex patterns (comma-separated)
	    --exclude-patterns <patterns> - exclude commits matching these regex patterns (comma-separated)
	    --include-scopes   <scopes>  - include only commits with these scopes (comma-separated)
	    --exclude-scopes   <scopes>  - exclude commits with these scopes (comma-separated)
	    --include-non-conventional   - include commits that don't follow conventional commit format
`);
	Deno.exit(0);
}

const repo = String(args._[0]);
const base = args._[1] ? String(args._[1]) : undefined;
const head = args._[2] ? String(args._[2]) : undefined;

const output: string = args.o ?? args.output ?? "CHANGELOG.md";
const tag: string = args.v ?? args.version;
const name: string = args.n ?? args.name;
const date: string = args.d ?? args.date;
const append: boolean = args.a ?? args.append;

// Parse new filtering options
const includePatterns = args["include-patterns"] ? String(args["include-patterns"]).split(",").map(p => p.trim()).filter(p => p) : undefined;
const excludePatterns = args["exclude-patterns"] ? String(args["exclude-patterns"]).split(",").map(p => p.trim()).filter(p => p) : undefined;
const includeScopes = args["include-scopes"] ? String(args["include-scopes"]).split(",").map(s => s.trim()).filter(s => s) : undefined;
const excludeScopes = args["exclude-scopes"] ? String(args["exclude-scopes"]).split(",").map(s => s.trim()).filter(s => s) : undefined;
const includeNonConventional: boolean = args["include-non-conventional"] ?? false;

// Build config object if any filtering options are provided
let config: Config | undefined;
if (includePatterns || excludePatterns || includeScopes || excludeScopes || includeNonConventional) {
	config = {
		categories: [], // Will be filled with defaults
		contributors: { exclude: [], includeBots: false }, // Will be filled with defaults
		commits: {
			includePatterns,
			excludePatterns,
			includeScopes,
			excludeScopes,
			includeNonConventional,
		}
	};
}

const changelog = await getDefaultChangelog(
	{ name: repo, base, head },
	{ name, tag, date },
	config,
);

try {
	// Ensure parent directory exists using platform-specific path handling
	const parentDir = dirname(output);
	if (parentDir !== "." && parentDir !== "") {
		await Deno.mkdir(parentDir, { recursive: true }).catch(() => {});
	}

	const encoder = new TextEncoder();
	let content = changelog;

	if (append) {
		const oldChangelog = await Deno.readTextFile(output).catch(_ => "");
		content = `${changelog}\n${oldChangelog}`;
	}

	await Deno.writeFile(output, encoder.encode(content), {
		mode: 0o644,
		create: true
	});
} catch (error) {
	console.error(`Failed to write changelog to ${output}:`, error);
	Deno.exit(1);
}
