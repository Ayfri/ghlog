import {getCommits, getNewestTag, groupCommits, processCommit} from "./utils.ts";
import type {Commit} from "./utils.ts";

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

	const commits: Commit[] = rawCommits.map(commit => processCommit(commit));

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
