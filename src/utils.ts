import { Octokit } from "octokit";

// Lazily initialised so --auth can be set on process.env before the first API call
let _octokit: Octokit | null = null;
const getOctokit = () => (_octokit ??= new Octokit({ auth: process.env.GITHUB_TOKEN }));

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
	const {data: tagRef} = await getOctokit().request("GET /repos/{owner}/{repo}/git/refs/tags/{tag}", {
		owner,
		repo,
		tag,
	});

	if (tagRef.object.type == "commit") return tagRef.object.sha;

	const {data: tagDetails} = await getOctokit().request("GET /repos/{owner}/{repo}/git/tags/{tag}", {
		owner,
		repo,
		tag: tagRef.object.sha,
	});
	return tagDetails.object.sha;
}

export async function getOldestCommit(owner: string, repo: string): Promise<string> {
	const {
		data: commits,
		headers: {link},
	} = await getOctokit().request("GET /repos/{owner}/{repo}/commits", {
		owner,
		repo,
	});

	const [, lastPage] = /page=([0-9]+)>; rel="last"/.exec(link ?? "") ?? [];

	if (lastPage) {
		const {data} = await getOctokit().request("GET /repos/{owner}/{repo}/commits", {
			owner,
			repo,
			page: Number(lastPage),
		});
		return data[data.length - 1].sha;
	} else {
		return commits[commits.length - 1].sha;
	}
}

export async function getNewestCommit(owner: string, repo: string): Promise<string> {
	const {data} = await getOctokit().request("GET /repos/{owner}/{repo}/commits", {
		owner,
		repo,
	});

	return data[0].sha;
}

export async function getNewestTag(owner: string, repo: string): Promise<string | undefined> {
	try {
		const {data} = await getOctokit().request("GET /repos/{owner}/{repo}/releases/latest", {
			owner,
			repo,
		});

		return data?.tag_name;
	} catch {
		return undefined;
	}
}

export async function getCommits(owner: string, repo: string, base?: string, head?: string): Promise<{
	head: RawCommit;
	base: RawCommit;
	commits: RawCommit[];
}> {
	const isCommitHash = (ref: string) => {
		const shortHashExp = /^[a-f0-9]{7}$/;
		const longHashExp = /^[a-f0-9]{40}$/;
		return shortHashExp.test(ref) || longHashExp.test(ref);
	};

	const baseRef: string | undefined = base ?? await getNewestTag(owner, repo);

	const baseCommit: string = baseRef && isCommitHash(baseRef) ?
	                           baseRef :
	                           baseRef ? await getTagCommit(owner, repo, baseRef) : await getOldestCommit(owner, repo);

	const headCommit: string = head ? await getTagCommit(owner, repo, head) : await getNewestCommit(owner, repo);

	const {data} = await getOctokit().request("GET /repos/{owner}/{repo}/compare/{base}...{head}", {
		owner,
		repo,
		base: baseCommit,
		head: headCommit,
	});

	const commits: RawCommit[] = [];

	// GitHub's commit author can be a full user, an empty object (unlinked account), or null - too
	// variable to type cleanly against the compare API response, hence the `any` here.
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

	// Construct base and head commits from the comparison data. When base and head are identical
	// (e.g. re-tagging with no new commits since the last release), GitHub returns an empty
	// `commits` array with status "identical" - that's a valid "nothing changed" result, not an error.
	const baseCommitData = data.base_commit;
	const headCommitData = data.commits.length ? data.commits[data.commits.length - 1] : baseCommitData;

	if (!baseCommitData || !headCommitData) {
		throw new Error(`Could not resolve commits to compare on ${owner}/${repo}`);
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
		.sort((a, b) => {
			if (a.message.toLowerCase() < b.message.toLowerCase()) return -1;
			if (a.message.toLowerCase() > b.message.toLowerCase()) return 1;
			return 0;
		})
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
