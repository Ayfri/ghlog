const API = "https://api.github.com";

/** Minimal GitHub REST client: the five endpoints below are all ghlog needs, so it carries no SDK. */
async function gh<T>(path: string): Promise<{ data: T; link: string | null }> {
	const token = process.env.GITHUB_TOKEN;
	const response = await fetch(`${API}${path}`, {
		headers: {
			accept: "application/vnd.github+json",
			"user-agent": "ghlog",
			...(token ? { authorization: `Bearer ${token}` } : {}),
		},
	});

	if (!response.ok) {
		const { message } = await response.json().catch(() => ({ message: response.statusText })) as { message?: string };
		throw new Error(`GitHub API ${response.status} on ${path}: ${message ?? response.statusText}`);
	}

	return { data: await response.json() as T, link: response.headers.get("link") };
}

interface GhRef {
	object: { type: string; sha: string };
}

interface GhCommit {
	sha: string;
	html_url: string;
	commit: {
		message: string;
		author?: { name: string } | null;
		committer?: { name: string } | null;
	};
	author?: { login: string } | null;
	committer?: { login: string } | null;
}

function parseConventionalCommit(message: string) {
	const match = /^([a-z]+)(?:\((.+?)\))?(!)?: (.+)/s.exec(message);
	if (!match) return { type: null, scope: null, subject: null, header: message.split("\n")[0], body: null, breaking: false };
	const [, type, scope, bang, rest] = match;
	const body = message.split("\n").slice(2).join("\n") || null;
	const breaking = Boolean(bang) || /^BREAKING[ -]CHANGE:/m.test(body ?? "");
	return {
		type,
		scope: scope ?? null,
		subject: rest.split("\n")[0],
		header: message.split("\n")[0],
		body,
		breaking,
	};
}

/**
 * Raw commit data as returned by the GitHub API
 */
export interface RawCommit {
	sha: string;
	url: string;
	author: string;
	message: string;
}

/**
 * Processed commit with parsed conventional commit information
 */
export interface Commit {
	sha: string;
	shortSha: string;
	url: string;
	author: string;
	type?: string;
	scope?: string;
	subject?: string;
	header?: string;
	body?: string;
	breaking: boolean;
	message: string;
}

export async function getTagCommit(owner: string, repo: string, tag: string): Promise<string> {
	const { data: tagRef } = await gh<GhRef>(`/repos/${owner}/${repo}/git/refs/tags/${tag}`);
	if (tagRef.object.type === "commit") return tagRef.object.sha;

	const { data: tagDetails } = await gh<GhRef>(`/repos/${owner}/${repo}/git/tags/${tagRef.object.sha}`);
	return tagDetails.object.sha;
}

export async function getOldestCommit(owner: string, repo: string): Promise<string> {
	// per_page=1 makes the last page number the commit count, so both requests carry a single commit instead of thirty
	const { data: commits, link } = await gh<GhCommit[]>(`/repos/${owner}/${repo}/commits?per_page=1`);

	const [, lastPage] = /page=([0-9]+)>; rel="last"/.exec(link ?? "") ?? [];
	if (!lastPage) return commits[commits.length - 1].sha;

	const { data } = await gh<GhCommit[]>(`/repos/${owner}/${repo}/commits?per_page=1&page=${lastPage}`);
	return data[data.length - 1].sha;
}

export async function getNewestCommit(owner: string, repo: string): Promise<string> {
	const { data } = await gh<GhCommit[]>(`/repos/${owner}/${repo}/commits?per_page=1`);
	return data[0].sha;
}

export async function getNewestTag(owner: string, repo: string): Promise<string | undefined> {
	try {
		const { data } = await gh<{ tag_name: string }>(`/repos/${owner}/${repo}/releases/latest`);
		return data.tag_name;
	} catch {
		return undefined;
	}
}

const isCommitHash = (ref: string) => /^[a-f0-9]{7}$/.test(ref) || /^[a-f0-9]{40}$/.test(ref);

// GitHub's commit author can be a full user, an empty object (unlinked account), or null, hence the cascade
const getCommitAuthor = (commit: GhCommit): string =>
	commit.author?.login ? `@${commit.author.login}`
	: commit.committer?.login ? `@${commit.committer.login}`
	: commit.commit?.author?.name ?? commit.commit?.committer?.name ?? "@ghost";

const toRawCommit = (commit: GhCommit): RawCommit => ({
	sha: commit.sha,
	url: commit.html_url,
	message: commit.commit.message,
	author: getCommitAuthor(commit),
});

export async function getCommits(owner: string, repo: string, base?: string, head?: string): Promise<{
	head: RawCommit;
	base: RawCommit;
	baseRef: string | undefined;
	commits: RawCommit[];
}> {
	const baseRef: string | undefined = base ?? await getNewestTag(owner, repo);

	// Base and head resolution are independent API calls, so pay for one round trip instead of two
	const [baseCommit, headCommit] = await Promise.all([
		baseRef && isCommitHash(baseRef) ? baseRef : baseRef ? getTagCommit(owner, repo, baseRef) : getOldestCommit(owner, repo),
		head ? getTagCommit(owner, repo, head) : getNewestCommit(owner, repo),
	]);

	const { data } = await gh<{ base_commit: GhCommit; commits: GhCommit[] }>(`/repos/${owner}/${repo}/compare/${baseCommit}...${headCommit}`);

	// When base and head are identical (e.g. re-tagging with no new commits since the last release), GitHub
	// returns an empty `commits` array with status "identical" - that's a valid "nothing changed" result, not an error.
	const baseCommitData = data.base_commit;
	const headCommitData = data.commits.at(-1) ?? baseCommitData;

	if (!baseCommitData || !headCommitData) {
		throw new Error(`Could not resolve commits to compare on ${owner}/${repo}`);
	}

	return {
		base: toRawCommit(baseCommitData),
		head: toRawCommit(headCommitData),
		baseRef,
		commits: data.commits.map(toRawCommit),
	};
}

export function processCommit(commit: RawCommit): Commit {
	const { sha, message, author, url } = commit;
	const parsedCommit = parseConventionalCommit(message);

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
		breaking: parsedCommit.breaking,
		message,
	};
}

export function groupCommits(commits: Commit[], filters: string[]) {
	const grouped: Record<string, Commit[]> = {_misc: []};

	filters.forEach((filter) => {
		grouped[filter] = [];
	});

	commits
		.slice()
		.sort((a, b) => a.message.toLowerCase() < b.message.toLowerCase() ? -1 : a.message.toLowerCase() > b.message.toLowerCase() ? 1 : 0)
		.forEach((commit) => {
			if (commit.breaking && filters.includes("BREAKING")) {
				grouped.BREAKING.push(commit);
			} else if (commit.type && filters.includes(commit.type)) {
				grouped[commit.type].push(commit);
			} else {
				grouped._misc.push(commit);
			}
		});

	return grouped;
}
