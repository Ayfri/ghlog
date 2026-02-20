# ghlog

[![Bun](https://img.shields.io/badge/bun-%23000000.svg?logo=bun)](https://bun.sh)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

Changelog generator for GitHub repositories that automatically categorizes commits following the [Conventional Commits](https://www.conventionalcommits.org) specification.

## Features

- Automatic commit categorization (feat, fix, docs, etc.)
- Sectioned markdown output with linked commit SHAs
- Configurable categories and contributor filtering
- CLI and programmatic API
- Flexible ref ranges — any commit, tag, or branch
- GitHub API authentication support

## Installation

```bash
git clone https://github.com/you/ghlog
cd ghlog
bun install
bun link          # makes `ghlog` available globally
```

Or run directly without installing:

```bash
bun run /path/to/ghlog.ts owner/repo
```

## Quick start

```bash
# Changelog for the latest release
ghlog owner/repo

# Between two tags
ghlog owner/repo v1.0.0 v2.0.0

# Custom output file and version tag
ghlog owner/repo -v v2.1.0 -o HISTORY.md

# Append to an existing file
ghlog owner/repo -a --name "My Release"
```

## CLI reference

```
ghlog <owner/repo> [base_ref] [head_ref] [...options]

Arguments
  base_ref  base git ref  (default: latest tag or initial commit)
  head_ref  head git ref  (default: latest commit)

Options
  -h, --help                          show help
  -o, --output <path>                 output file           (default: CHANGELOG.md)
  -v, --version <version>             release tag
  -n, --name <name>                   release name
  -d, --date <date>                   release date          (default: today)
  -a, --append                        append to existing file
      --auth <token>                  GitHub access token
      --include-patterns <patterns>   include commits matching regex (comma-separated)
      --exclude-patterns <patterns>   exclude commits matching regex (comma-separated)
      --include-scopes <scopes>       include only commits with these scopes
      --exclude-scopes <scopes>       exclude commits with these scopes
      --include-non-conventional      include non-conventional commits
```

### Environment variables

| Variable       | Description                               |
|----------------|-------------------------------------------|
| `GITHUB_TOKEN` | GitHub API token (alternative to `--auth`) |

## Output format

````markdown
# v2.1.0 (2026-02-20)

### New Features

- **`feat(auth)`**: add OAuth2 login flow [`a1b2c3d`](https://github.com/…)

### Bug Fixes

- **`fix`**: resolve memory leak in cache [`e4f5g6h`](https://github.com/…)

**Contributors**: @alice, @bob

**Full changelog**: https://github.com/owner/repo/compare/v2.0.0..v2.1.0
````

## Programmatic API

### `getDefaultChangelog(repo, release?, config?)`

High-level — returns a formatted markdown string.

```typescript
import { getDefaultChangelog } from "./mod.ts";

const md = await getDefaultChangelog(
  { name: "microsoft/vscode", base: "1.80.0", head: "1.81.0" },
  { tag: "v1.81.0", name: "August 2023" },
);
console.log(md);
```

### `getChangeLog(repo, base?, head?, config?)`

Low-level — returns structured data for custom processing.

```typescript
import { getChangeLog } from "./mod.ts";

const { changes, _meta } = await getChangeLog("owner/repo", "v1.0.0", "v2.0.0");

for (const { title, commits } of changes) {
  console.log(`${title}: ${commits.length} commits`);
}
```

Return shape:

```typescript
{
  changes: {
    commits: Commit[];
    count: number;
    name: string;
    title: string;
  }[];
  _meta: {
    commits: { all: Commit[]; base: Commit; count: number; groups: Record<string, Commit[]>; head: Commit };
    compareUrl: string;
    config: { default: Config; final: Config; input?: Config };
    contributors: string[];
    repo: { fullname: string; name: string; owner: string };
  };
}
```

## Configuration

### `Config` interface

```typescript
interface Config {
  categories: {
    name: string;   // commit type to match
    title: string;  // section heading in the output
  }[];
  commits: {
    excludePatterns?: string[];
    excludeScopes?: string[];
    includeNonConventional?: boolean;
    includePatterns?: string[];
    includeScopes?: string[];
  };
  contributors: {
    exclude: string[];
    includeBots: boolean;
  };
}
```

### Default categories

| Type       | Section          |
|------------|------------------|
| `BREAKING` | Breaking Changes |
| `build`    | Builds           |
| `chore`    | Chores           |
| `ci`       | CI/CD            |
| `docs`     | Documentation    |
| `feat`     | New Features     |
| `fix`      | Bug Fixes        |
| `perf`     | Performance      |
| `refactor` | Refactors        |
| `revert`   | Reverts          |
| `style`    | Styles           |
| `test`     | Tests            |

### Custom configuration

```typescript
import { getChangeLog, type Config } from "./mod.ts";

const config: Config = {
  categories: [
    { name: "feat",     title: "Features" },
    { name: "fix",      title: "Fixes" },
    { name: "security", title: "Security" },
  ],
  commits: {
    excludePatterns: ["wip|draft|temp"],
    includeScopes: ["ui", "api"],
  },
  contributors: {
    exclude: ["@dependabot"],
    includeBots: false,
  },
};

const { changes, _meta } = await getChangeLog("owner/repo", "v1.0.0", "v2.0.0", config);
```

### Commit filtering

```typescript
commits: {
  includePatterns: ["SECURITY|HOTFIX"],  // include commits matching any of these regexes
  excludePatterns: ["wip|draft|temp"],   // exclude commits matching any of these regexes
  includeScopes:   ["ui", "api"],        // include only these scopes
  excludeScopes:   ["tests", "docs"],    // exclude these scopes
  includeNonConventional: false,         // include commits without a type prefix
}
```

## Authentication

```bash
# Via flag
ghlog owner/private-repo --auth ghp_your_token

# Via environment variable
export GITHUB_TOKEN=ghp_your_token
ghlog owner/private-repo
```

## License

[MIT](LICENSE)
