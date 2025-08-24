import {Octokit, parseCommit, parseArgs} from './deps.ts';

/**
 * Retrieves the GitHub API authentication token from CLI arguments or environment variables
 * @returns GitHub API token if available, undefined otherwise
 * @private
 */
function getGitHubToken(): string | undefined {
	return parseArgs(Deno.args).auth ?? Deno.env.get("GITHUB_TOKEN");
}

/**
 * Raw commit data as returned by the GitHub API
 */
export interface RawCommit {
	/** Full commit SHA */
	sha: string;
	/** GitHub URL to the commit */
	url: string;
	/** GitHub username or name of the commit author */
	author: string;
	/** Raw commit message */
	message: string;
}

/**
 * Processed commit with parsed conventional commit information
 */
export interface Commit {
	/** Full commit SHA */
	sha: string;
	/** Shortened commit SHA (first 7 characters) */
	shortSha: string;
	/** GitHub URL to the commit */
	url: string;
	/** GitHub username or name of the commit author */
	author: string;
	/** Conventional commit type (feat, fix, docs, etc.) */
	type?: string;
	/** Conventional commit scope (optional) */
	scope?: string;
	/** Conventional commit subject line */
	subject?: string;
	/** Conventional commit header (type[scope]: subject) */
	header?: string;
	/** Conventional commit body (optional) */
	body?: string;
	/** Original raw commit message */
	message: string;
}

const octokit = new Octokit({auth: getGitHubToken()});

/**
 * Retrieves the commit hash that a given tag points to
 * @param owner - GitHub username or organization name
 * @param repo - Repository name
 * @param tag - Tag name to resolve to a commit hash
 * @returns The commit hash that the tag points to
 * @throws Error if the tag is not found or is invalid
 */
export async function getTagCommit(owner: string, repo: string, tag: string): Promise<string> {
	const {data: tagRef} = await octokit.request("GET /repos/{owner}/{repo}/git/refs/tags/{tag}", {
		owner,
		repo,
		tag,
	});

	if (tagRef.object.type == "commit") return tagRef.object.sha;

	const {data: tagDetails} = await octokit.request("GET /repos/{owner}/{repo}/git/tags/{tag}", {
		owner,
		repo,
		tag: tagRef.object.sha,
	});
	return tagDetails.object.sha;
}

/**
 * Get the commit hash of oldest commit in a given repo
 * @param owner username of repo owner
 * @param repo repo name
 * @returns commit hash
 */
export async function getOldestCommit(owner: string, repo: string): Promise<string> {
	const {
		data: commits,
		headers: {link},
	} = await octokit.request("GET /repos/{owner}/{repo}/commits", {
		owner,
		repo,
	});

	const [, lastPage] = /page=([0-9]+)>; rel="last"/.exec(link ?? "") ?? [];

	if (lastPage) {
		const {data} = await octokit.request("GET /repos/{owner}/{repo}/commits", {
			owner,
			repo,
			page: Number(lastPage),
		});
		return data[data.length - 1].sha;
	} else {
		return commits[commits.length - 1].sha;
	}
}

/**
 * Get commit hash of the newest commit in a given repo
 * @param owner username of repo owner
 * @param repo repo name
 * @returns commit hash
 */
export async function getNewestCommit(owner: string, repo: string): Promise<string> {
	const {data} = await octokit.request("GET /repos/{owner}/{repo}/commits", {
		owner,
		repo,
	});

	return data[0].sha;
}

/**
 * Get name of the newest tag in a given repo
 * @param owner username of repo owner
 * @param repo repo name
 * @returns tag name
 */
export async function getNewestTag(owner: string, repo: string): Promise<string | undefined> {
	try {
		const {data} = await octokit.request("GET /repos/{owner}/{repo}/releases/latest", {
			owner,
			repo,
		});

		return data?.tag_name;
	} catch {
		return undefined;
	}
}

/**
 * Fetches commits between two references from a GitHub repository
 *
 * @param owner - GitHub username or organization name
 * @param repo - Repository name
 * @param base - Base reference (tag, branch, or commit SHA). If not provided, uses latest tag or first commit
 * @param head - Head reference (tag, branch, or commit SHA). If not provided, uses latest commit
 * @returns Object containing base commit, head commit, and array of commits between them
 * @throws Error if no new commits are found between the references
 *
 * @example
 * ```typescript
 * const { commits, base, head } = await getCommits("microsoft", "vscode", "1.80.0", "1.81.0");
 * console.log(`Found ${commits.length} commits between ${base.sha} and ${head.sha}`);
 * ```
 */
export async function getCommits(owner: string, repo: string, base?: string, head?: string): Promise<{
	head: RawCommit;
	base: RawCommit;
	commits: RawCommit[];
}> {
	const isCommitHash = (ref: string) => {
		const shortHashExp = /([a-f0-9]{7})/;
		const longHashExp = /([a-f0-9]{40})/;
		return shortHashExp.test(ref) || longHashExp.test(ref);
	};

	const baseRef: string | undefined = base ?? await getNewestTag(owner, repo);

	const baseCommit: string = baseRef && isCommitHash(baseRef) ?
	                           baseRef :
	                           baseRef ? await getTagCommit(owner, repo, baseRef) : await getOldestCommit(owner, repo);

	const headCommit: string = head ? await getTagCommit(owner, repo, head) : await getNewestCommit(owner, repo);

	const {data} = await octokit.request("GET /repos/{owner}/{repo}/compare/{base}...{head}", {
		owner,
		repo,
		base: baseCommit,
		head: headCommit,
	});

	const commits: RawCommit[] = [];

	// deno-lint-ignore no-explicit-any
	const getCommitAuthor = (commit: any): string => {
		if (commit.author) {
			return `@${commit.author.login}`;
		} else if (commit.committer) {
			return `@${commit.committer.login}`;
		} else if (commit.commit) {
			if (commit.commit.author) {
				return commit.commit.author.name;
			} else if (commit.commit.committer) {
				return commit.commit.committer.name;
			}
		}

		return "@ghost";
	};

	for (const commit of data.commits) {
		commits.push({
			sha: commit.sha,
			url: commit.html_url,
			message: commit.commit.message,
			author: getCommitAuthor(commit),
		});
	}

	// Construct base and head commits from the comparison data
	const baseCommitData = data.base_commit;
	const headCommitData = data.commits[data.commits.length - 1];

	if (!baseCommitData || !headCommitData) {
		throw new Error(`No new commits found from last release on ${owner}/${repo}`);
	}

	return {
		base: {
			sha: baseCommitData.sha,
			url: baseCommitData.html_url,
			message: baseCommitData.commit.message,
			author: getCommitAuthor(baseCommitData),
		},
		head: {
			sha: headCommitData.sha,
			url: headCommitData.html_url,
			message: headCommitData.commit.message,
			author: getCommitAuthor(headCommitData),
		},
		commits,
	};
}

/**
 * Extract metadata from `RawCommit` message
 * @param commits `RawCommit`
 * @returns `Commit` with extended metadata
 */
export function processCommit(commit: RawCommit): Commit {
	const {
		sha,
		message,
		author,
		url,
	} = commit;
	const parsedCommit = parseCommit(message);

	return {
		sha,
		shortSha: sha.substring(0, 7),
		url,
		author,
		type: parsedCommit.type ?? undefined,
		scope: parsedCommit.scope ?? undefined,
		subject: parsedCommit.subject ?? undefined,
		header: parsedCommit.header ?? undefined,
		body: parsedCommit.body ?? undefined,
		message,
	};
}

/**
 * Group `Commit`s together based on types
 * @param commits array of `Commit`s
 * @param filters array of filters to group commits
 * @returns array of groups of `Commit`s
 */
export function groupCommits(commits: Commit[], filters: string[]) {
	const grouped: Record<string, Commit[]> = {_misc: []};

	filters.forEach((filter) => {
		grouped[filter] = [];
	});

	commits
		.slice()
		.sort((a, b) => {
			if (a.message.toLowerCase() < b.message.toLowerCase()) return -1;
			if (a.message.toLowerCase() > b.message.toLowerCase()) return 1;
			return 0;
		})
		.forEach((commit) => {
			if (commit.type && filters.includes(commit.type)) {
				grouped[commit.type].push(commit);
			} else {
				grouped._misc.push(commit);
			}
		});

	return grouped;
}
