import {getChangeLog, type Config} from './src/main.ts';

// Re-export main functionality
export {getChangeLog, type Config} from './src/main.ts';

/**
 * Generate a formatted changelog using the default template
 * @param repo Repository information with name and optional base/head refs
 * @param release Optional release information (tag, name, date)
 * @param config Optional changelog configuration
 * @returns Formatted changelog as a string
 */
export async function getDefaultChangelog(
	repo: {
		name: string;
		base?: string;
		head?: string;
	},
	release?: {
		tag?: string;
		name?: string;
		date?: string;
	},
	config?: Config,
): Promise<string> {
	const changelog = await getChangeLog(repo.name, repo.base, repo.head, config);

	return `

# Changelog

${
		[...new Set(changelog._meta.commits.all
			.map(commit => {
				const partsRegex = /^([a-z]+)(?:\((.+)\))?:\s?(.+)$/s;

				const parts = partsRegex.exec(commit.message);
				let [type, scope, subject] = parts ? parts.slice(1) : ['', '', commit.message];
				subject = subject.replace(/\s*Closes (#\d+(?:,\s+#\d+)*)\.?/g, ' $1');

				const prefix = type ? `**\`${type}${scope ? `(${scope})` : ''}\`**: ` : '';

				return `- ${prefix}${subject} ${changelog._meta.commits.all
					.filter(c => c.message === commit.message)
					.map(commit => commit.shortSha)
					.sort()
					.join(' ')
				}`;
			}),
		).values()]
			.sort()
			.join('\n')
	}

**Full changelog**: ${changelog._meta.compareUrl}${release?.tag}
`;
}
