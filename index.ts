import { getChangeLog, type Config } from "./src/main.ts";

export { getChangeLog, type Config } from "./src/main.ts";

export async function getDefaultChangelog(
	repo: {
		base?: string;
		head?: string;
		name: string;
	},
	release?: {
		tag?: string;
		hideContributors?: boolean;
		title?: string;
	},
	config?: Config,
): Promise<string> {
	const { changes, _meta } = await getChangeLog(repo.name, repo.base, repo.head, config);

	const sections = changes.map(({ title, commits }) => {
		// Commits sharing a message collapse into one line listing every sha, so group by message once instead of rescanning per commit
		const byMessage = new Map<string, typeof commits>();
		for (const commit of commits) {
			const group = byMessage.get(commit.message);
			if (group) group.push(commit);
			else byMessage.set(commit.message, [commit]);
		}

		const lines = Array.from(byMessage.values(), (group) => {
			const [commit] = group;
			const subject = (commit.subject ?? commit.message.split("\n")[0]).replace(/\s*Closes (#\d+(?:,\s+#\d+)*)\.?/g, " $1").trim();
			const scope = commit.scope ? `(${commit.scope})` : "";
			const bang = commit.breaking ? "!" : "";
			const prefix = commit.type ? `**\`${commit.type}${scope}${bang}\`**: ` : "";
			const shas = group.map((c) => `[\`${c.shortSha}\`](${c.url})`).sort().join(" ");
			return `- ${prefix}${subject} ${shas}`.trimEnd();
		})
			.sort()
			.join("\n");

		return `### ${title}\n\n${lines}`;
	});

	const contributorsLine = !release?.hideContributors && _meta.contributors.length ? `\n**Contributors**: ${_meta.contributors.join(", ")}\n` : "";
	const body = sections.length ? sections.join("\n\n") : "- No changes were required.";

	return [
		...(release?.title ? [`# ${release.title}`, ""] : []),
		body,
		"",
		contributorsLine,
		`**Full changelog**: ${_meta.compareUrl}${release?.tag ?? ""}`,
		"",
	].join("\n");
}
