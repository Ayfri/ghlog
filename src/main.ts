import {getCommits, getNewestTag, groupCommits, processCommit} from "./utils.ts";
import type {Commit, RawCommit} from "./utils.ts";

/**
 * Configuration interface for customizing changelog generation
 */
export interface Config {
	/** Array of commit categories with their display properties */
	categories: {
		/** The commit type to match (e.g., "feat", "fix", "BREAKING") */
		name: string;
		/** Emoji to display for this category */
		emoji: string;
		/** Human-readable title for this category */
		title: string;
	}[];
	/** Contributor filtering options */
	contributors: {
		/** Array of GitHub usernames to exclude from contributor list */
		exclude: string[];
		/** Whether to include bot commits in the changelog */
		includeBots: boolean;
	};
	/** Commit filtering options */
	commits: {
		/** Include commits that match these patterns (regex strings) */
		includePatterns?: string[];
		/** Exclude commits that match these patterns (regex strings) */
		excludePatterns?: string[];
		/** Include only commits with these scopes (array of scope names) */
		includeScopes?: string[];
		/** Exclude commits with these scopes (array of scope names) */
		excludeScopes?: string[];
		/** Whether to include commits that don't follow conventional commit format */
		includeNonConventional?: boolean;
	};
}

/**
 * Filters commits based on the provided configuration
 * @param commits Array of raw commits to filter
 * @param config Configuration containing filtering options
 * @returns Filtered array of raw commits
 */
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

/**
 * Default changelog configuration
 */
export const defaultConfig: Config = {
	categories: [
		{
			name: "BREAKING",
			emoji: "💥",
			title: "Breaking Changes",
		},
		{
			name: "feat",
			emoji: "🚀",
			title: "New Features",
		},
		{
			name: "fix",
			emoji: "🐛",
			title: "Bug fixes",
		},
		{
			name: "docs",
			emoji: "📚",
			title: "Documentation",
		},
		{
			name: "style",
			emoji: "🎨",
			title: "Styles",
		},
		{
			name: "refactor",
			emoji: "♻️",
			title: "Refactors",
		},
		{
			name: "perf",
			emoji: "💨",
			title: "Performance",
		},
		{
			name: "test",
			emoji: "🔬",
			title: "Tests",
		},
		{
			name: "build",
			emoji: "👷",
			title: "Builds",
		},
		{
			name: "ci",
			emoji: "✔️",
			title: "CI/CD",
		},
		{
			name: "chore",
			emoji: "✏️",
			title: "Chores",
		},
		{
			name: "revert",
			emoji: "⏪",
			title: "Reverts",
		},
	],
	contributors: {
		exclude: ["@web-flow", "@ghost"],
		includeBots: false,
	},
	commits: {
		includeNonConventional: false,
	},
};

/**
 * Generates a comprehensive changelog with grouped commits and metadata
 *
 * @param repo - Repository name in format "owner/repo"
 * @param base - Git reference (tag, branch, or commit SHA) for the base commit.
 *               If not provided, uses the latest tag or repository's first commit
 * @param head - Git reference (tag, branch, or commit SHA) for the head commit.
 *               If not provided, uses the latest commit
 * @param config - Optional configuration to customize categories and filtering
 * @returns Object containing categorized changes and metadata about the generation
 *
 * @example
 * ```typescript
 * const { changes, _meta } = await getChangeLog("microsoft/vscode", "1.80.0", "1.81.0");
 * console.log(`Found ${changes.length} categories with ${changes.reduce((sum, c) => sum + c.count, 0)} commits`);
 * ```
 */
export async function getChangeLog(repo: string, base?: string, head?: string, config?: Config) {
	const [owner, repository] = repo.split("/");

	const configuration: Config = Object.assign({}, defaultConfig, config);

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
		name: string;
		title: string;
		emoji: string;
		count: number;
		commits: Commit[];
	}[] = [];

	const allCommits: Commit[] = [];

	const authors: string[] = [];

	configuration.categories.forEach(({
		                                  name,
		                                  title,
		                                  emoji,
	                                  }) => {
		if (groups[name].length) {
			groups[name].forEach(({author}) => authors.push(author));
			allCommits.push(...groups[name]);
			changes.push({
				name,
				title,
				emoji,
				count: groups[name].length,
				commits: groups[name],
			});
		}
	});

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

	const latestTag = await getNewestTag(owner, repository);

	const _meta= {
		repo: {
			owner: owner,
			name: repository,
			fullname: repo,
		},
		commits: {
			base: processCommit(baseCommit),
			head: processCommit(headCommit),
			all: commits,
			count: commits.length,
			groups,
		},
		config: {
			default: defaultConfig,
			input: config,
			final: configuration,
		},
		contributors: getContributors(authors),
	    compareUrl: `https://github.com/${repo}/compare/${latestTag}..`
	};

	return {
		changes,
		_meta,
	};
}
