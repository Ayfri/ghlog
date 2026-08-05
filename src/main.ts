import {getCommits, getNewestTag, groupCommits, processCommit} from "./utils.ts";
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

function filterCommits(commits: RawCommit[], config: Config): RawCommit[] {
	const { commits: commitConfig } = config;

	return commits.filter(commit => {
		// Check if commit follows conventional format
		const isConventional = /^([a-z]+)(?:\((.+)\))?:/.test(commit.message);

		// Skip non-conventional commits if not explicitly included
		if (!isConventional && !commitConfig.includeNonConventional) {
			return false;
		}

		if (isConventional) {
			const match = commit.message.match(/^([a-z]+)(?:\((.+)\))?:/);
			if (match) {
				const [, type, scope] = match;

				// Check type inclusion/exclusion
				if (commitConfig.includeTypes && commitConfig.includeTypes.length > 0) {
					if (!commitConfig.includeTypes.includes(type)) {
						return false;
					}
				}

				if (commitConfig.excludeTypes && commitConfig.excludeTypes.length > 0) {
					if (commitConfig.excludeTypes.includes(type)) {
						return false;
					}
				}

				// Check scope inclusion/exclusion
				if (commitConfig.includeScopes && commitConfig.includeScopes.length > 0) {
					if (!scope || !commitConfig.includeScopes.includes(scope)) {
						return false;
					}
				}

				if (commitConfig.excludeScopes && commitConfig.excludeScopes.length > 0) {
					if (scope && commitConfig.excludeScopes.includes(scope)) {
						return false;
					}
				}
			}
		}

		// Check pattern inclusion/exclusion
		if (commitConfig.includePatterns && commitConfig.includePatterns.length > 0) {
			const matchesInclude = commitConfig.includePatterns.some(pattern => {
				try {
					return new RegExp(pattern).test(commit.message);
				} catch {
					// Invalid regex pattern, treat as no match
					return false;
				}
			});
			if (!matchesInclude) return false;
		}

		if (commitConfig.excludePatterns && commitConfig.excludePatterns.length > 0) {
			const matchesExclude = commitConfig.excludePatterns.some(pattern => {
				try {
					return new RegExp(pattern).test(commit.message);
				} catch {
					// Invalid regex pattern, treat as no match
					return false;
				}
			});
			if (matchesExclude) return false;
		}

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
		const contributors = new Set(allContributors);
		if (!configuration.contributors.includeBots) {
			allContributors.forEach(contributor => {
				if (contributor.endsWith("[bot]")) contributors.delete(contributor);
			});
		}
		configuration.contributors.exclude.forEach(contributor => {
			contributors.delete(contributor);
		});
		return Array.from(contributors);
	};

	const latestTag = base ?? await getNewestTag(owner, repository) ?? baseCommit.sha;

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
