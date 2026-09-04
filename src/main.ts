import {getCommits, groupCommits, processCommit} from "./utils.ts";
import type {Commit, RawCommit} from "./utils.ts";

export interface Config {
	categories: {
		name: string;
		title: string;
	}[];
	commits: {
		excludePatterns?: string[];
		excludeScopes?: string[];
		excludeTypes?: string[];
		includeNonConventional?: boolean;
		includePatterns?: string[];
		includeScopes?: string[];
		includeTypes?: string[];
	};
	contributors: {
		exclude: string[];
		includeBots: boolean;
	};
	noCategories?: boolean;
}

const CONVENTIONAL = /^([a-z]+)(?:\((.+)\))?:/;

function filterCommits(commits: RawCommit[], config: Config): RawCommit[] {
	const {excludePatterns, excludeScopes, excludeTypes, includeNonConventional, includePatterns, includeScopes, includeTypes} = config.commits;

	// Patterns come from the CLI, so compile them once and silently drop the invalid ones rather than rebuilding a RegExp per commit
	const compile = (patterns?: string[]) => patterns?.length
		? patterns.flatMap(pattern => {
			try {
				return [new RegExp(pattern)];
			} catch {
				return [];
			}
		})
		: undefined;

	const include = compile(includePatterns);
	const exclude = compile(excludePatterns);

	return commits.filter(commit => {
		const match = CONVENTIONAL.exec(commit.message);
		if (!match && !includeNonConventional) return false;

		if (match) {
			const [, type, scope] = match;
			if (includeTypes?.length && !includeTypes.includes(type)) return false;
			if (excludeTypes?.length && excludeTypes.includes(type)) return false;
			if (includeScopes?.length && (!scope || !includeScopes.includes(scope))) return false;
			if (excludeScopes?.length && scope && excludeScopes.includes(scope)) return false;
		}

		if (include && !include.some(pattern => pattern.test(commit.message))) return false;
		if (exclude && exclude.some(pattern => pattern.test(commit.message))) return false;

		return true;
	});
}

export const defaultConfig: Config = {
	categories: [
		{ name: "BREAKING", title: "Breaking Changes" },
		{ name: "build",    title: "Builds" },
		{ name: "chore",    title: "Chores" },
		{ name: "ci",       title: "CI/CD" },
		{ name: "docs",     title: "Documentation" },
		{ name: "feat",     title: "New Features" },
		{ name: "fix",      title: "Bug Fixes" },
		{ name: "perf",     title: "Performance" },
		{ name: "refactor", title: "Refactors" },
		{ name: "revert",   title: "Reverts" },
		{ name: "style",    title: "Styles" },
		{ name: "test",     title: "Tests" },
	],
	commits: {
		includeNonConventional: false,
	},
	contributors: {
		exclude: ["@web-flow", "@ghost"],
		includeBots: false,
	},
};

export async function getChangeLog(repo: string, base?: string, head?: string, config?: Config) {
	const [owner, repository] = repo.split("/");

	const configuration: Config = Object.assign({}, defaultConfig, config);

	// When noCategories is set, include non-conventional commits automatically
	if (configuration.noCategories) {
		configuration.commits = { ...configuration.commits, includeNonConventional: true };
	}

	const {
		commits: rawCommits,
		base: baseCommit,
		head: headCommit,
		baseRef,
	} = await getCommits(owner, repository, base, head);

	// Apply commit filtering based on configuration
	const filteredRawCommits = filterCommits(rawCommits, configuration);

	const commits: Commit[] = filteredRawCommits.map(commit => processCommit(commit));

	const filters: string[] = configuration.categories.map(({name}) => name);

	const groups: Record<string, Commit[]> = groupCommits(commits, filters);

	const changes: {
		commits: Commit[];
		count: number;
		name: string;
		title: string;
	}[] = [];

	const authors: string[] = [];

	if (configuration.noCategories) {
		commits.forEach(({ author }) => authors.push(author));
		if (commits.length) {
			changes.push({
				commits,
				count: commits.length,
				name: "_all",
				title: "Changes",
			});
		}
	} else {
		configuration.categories.forEach(({ name, title }) => {
			if (groups[name].length) {
				groups[name].forEach(({ author }) => authors.push(author));
				changes.push({
					commits: groups[name],
					count: groups[name].length,
					name,
					title,
				});
			}
		});
	}

	const getContributors = (allContributors: string[]) => {
		const excluded = new Set(configuration.contributors.exclude);
		return Array.from(new Set(allContributors))
			.filter(contributor => !excluded.has(contributor) && (configuration.contributors.includeBots || !contributor.endsWith("[bot]")));
	};

	const latestTag = baseRef ?? baseCommit.sha;

	const _meta = {
		commits: {
			all: commits,
			base: processCommit(baseCommit),
			count: commits.length,
			groups,
			head: processCommit(headCommit),
		},
		compareUrl: `https://github.com/${repo}/compare/${latestTag}..`,
		config: {
			default: defaultConfig,
			final: configuration,
			input: config,
		},
		contributors: getContributors(authors),
		repo: {
			fullname: repo,
			name: repository,
			owner,
		},
	};

	return {
		changes,
		_meta,
	};
}
