# ghlog

[![Deno](https://img.shields.io/badge/deno-2.0.0-green.svg)](https://deno.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A powerful changelog generator for GitHub repositories that automatically categorizes commits using [Conventional Commits](https://www.conventionalcommits.org) specification.

## ✨ Features

- 🤖 **Automatic categorization** - Groups commits by type (feat, fix, docs, etc.)
- 🎨 **Rich formatting** - Beautiful markdown output with emojis and structured sections
- 🔧 **Highly configurable** - Customize categories, emojis, and filtering rules
- 🚀 **Multiple APIs** - Both high-level and low-level APIs for different use cases
- 💻 **CLI & Library** - Use as a command-line tool or import as a module
- 🏷️ **Flexible ranges** - Generate changelogs between any commits, tags, or branches
- 📊 **Rich metadata** - Includes contributor stats, commit links, and comparison URLs
- 🔒 **GitHub Integration** - Seamless GitHub API integration with authentication support

## 📦 Installation

### As a CLI Tool

```bash
# Install globally
deno install -A https://deno.land/x/ghlog/ghlog.ts

# Or run directly without installation
deno run -A https://deno.land/x/ghlog/ghlog.ts --help
```

### As a Library

```typescript
import { getDefaultChangelog, getChangeLog } from "https://deno.land/x/ghlog/mod.ts";
```

## 🚀 Quick Start

### CLI Usage

```bash
# Generate changelog for the latest release
ghlog owner/repository

# Generate changelog between specific tags
ghlog owner/repository v1.0.0 v2.0.0

# Generate changelog from last tag to specific commit
ghlog owner/repository v1.0.0 abc123

# Custom output file and version
ghlog owner/repository -v v2.1.0 -o HISTORY.md

# Append to existing changelog
ghlog owner/repository -a --name "My Release"
```

### Programmatic Usage

```typescript
import { getDefaultChangelog } from "https://deno.land/x/ghlog/mod.ts";

// Simple usage with default template
const changelog = await getDefaultChangelog({
  name: "microsoft/vscode",
  base: "1.80.0",
  head: "1.81.0"
});

console.log(changelog);
```

## 📖 API Reference

### `getDefaultChangelog(repo, release?, config?)`

High-level function that generates a formatted changelog using the default template.

**Parameters:**
- `repo` - Repository information
  - `name`: Repository in "owner/repo" format
  - `base?`: Base commit/tag (optional)
  - `head?`: Head commit/tag (optional)
- `release?` - Release metadata
  - `tag?`: Release tag
  - `name?`: Release name
  - `date?`: Release date
- `config?`: Custom configuration (optional)

**Returns:** Formatted changelog string

### `getChangeLog(repo, base?, head?, config?)`

Low-level function that returns structured changelog data for custom processing.

**Parameters:**
- `repo`: Repository in "owner/repo" format
- `base?`: Base commit/tag (optional)
- `head?`: Head commit/tag (optional)
- `config?`: Custom configuration (optional)

**Returns:**
```typescript
{
  changes: Array<{
    name: string;
    title: string;
    emoji: string;
    count: number;
    commits: Commit[];
  }>;
  _meta: {
    repo: { owner: string; name: string; fullname: string };
    commits: {
      base: Commit;
      head: Commit;
      all: Commit[];
      count: number;
      groups: Record<string, Commit[]>;
    };
    config: { default: Config; input?: Config; final: Config };
    contributors: string[];
    compareUrl: string;
  };
}
```

### `Config` Interface

```typescript
interface Config {
  categories: Array<{
    name: string;    // Commit type to match
    emoji: string;   // Emoji for the category
    title: string;   // Display title
  }>;
  contributors: {
    exclude: string[];    // GitHub usernames to exclude
    includeBots: boolean; // Whether to include bot commits
  };
}
```

## ⚙️ Configuration

### Default Configuration

```typescript
const defaultConfig = {
  categories: [
    { name: "BREAKING", emoji: "💥", title: "Breaking Changes" },
    { name: "feat", emoji: "🚀", title: "New Features" },
    { name: "fix", emoji: "🐛", title: "Bug Fixes" },
    { name: "docs", emoji: "📚", title: "Documentation" },
    { name: "style", emoji: "🎨", title: "Styles" },
    { name: "refactor", emoji: "♻️", title: "Refactoring" },
    { name: "perf", emoji: "💨", title: "Performance" },
    { name: "test", emoji: "🔬", title: "Tests" },
    { name: "build", emoji: "👷", title: "Build System" },
    { name: "ci", emoji: "✔️", title: "CI/CD" },
    { name: "chore", emoji: "✏️", title: "Chores" },
    { name: "revert", emoji: "⏪", title: "Reverts" }
  ],
  contributors: {
    exclude: ["@web-flow", "@ghost"],
    includeBots: false
  }
};
```

### Custom Configuration Example

```typescript
import { getChangeLog, type Config } from "https://deno.land/x/ghlog/mod.ts";

const customConfig: Config = {
  categories: [
    { name: "feat", emoji: "✨", title: "Features" },
    { name: "fix", emoji: "🔧", title: "Fixes" },
    { name: "security", emoji: "🔒", title: "Security" }
  ],
  contributors: {
    exclude: ["@dependabot", "@renovate"],
    includeBots: true
  }
};

const { changes, _meta } = await getChangeLog("owner/repo", "v1.0.0", "v2.0.0", customConfig);
```

### Commit Filtering

The `commits` configuration object allows you to filter commits based on patterns and scopes:

```typescript
const filteredConfig: Config = {
  categories: [...], // your categories
  contributors: {...}, // your contributor settings
  commits: {
    // Include commits that match these regex patterns
    includePatterns: ["SECURITY", "BREAKING"],
    // Exclude commits that match these regex patterns
    excludePatterns: ["wip", "draft"],
    // Include only commits with these scopes
    includeScopes: ["ui", "api", "core"],
    // Exclude commits with these scopes
    excludeScopes: ["tests", "docs"],
    // Whether to include non-conventional commits
    includeNonConventional: false,
  }
};
```

**Pattern Examples:**
- `SECURITY|BUG|HOTFIX` - Include security-related commits
- `^feat:` - Only include feature commits
- `BREAKING` - Include breaking changes
- `wip|draft|temp` - Exclude work-in-progress commits

**Scope Examples:**
- `ui,frontend,components` - Only UI-related changes
- `api,backend,server` - Only backend changes
- `tests,docs` - Exclude testing and documentation

## 📋 CLI Options

| Option | Short | Default | Description |
|--------|-------|---------|-------------|
| `--help` | `-h` | | Show help information |
| `--output` | `-o` | `CHANGELOG.md` | Output file location |
| `--version` | `-v` | `UNRELEASED` | Release version tag |
| `--date` | `-d` | Current date | Release date |
| `--name` | `-n` | | Release name |
| `--append` | `-a` | `false` | Append to existing changelog |
| `--auth` | | | GitHub personal access token |
| `--include-patterns` | | | Include commits matching these regex patterns (comma-separated) |
| `--exclude-patterns` | | | Exclude commits matching these regex patterns (comma-separated) |
| `--include-scopes` | | | Include only commits with these scopes (comma-separated) |
| `--exclude-scopes` | | | Exclude commits with these scopes (comma-separated) |
| `--include-non-conventional` | | `false` | Include commits that don't follow conventional commit format |

### Environment Variables

- `GITHUB_TOKEN` - GitHub API token (alternative to `--auth`)

## 🎯 Examples

### Basic CLI Usage

```bash
# Generate changelog for latest changes
ghlog microsoft/vscode

# Generate changelog between versions
ghlog facebook/react v18.0.0 v18.1.0

# Custom output and version
ghlog vercel/next.js -v v14.0.0 -o RELEASES.md

# Append to existing file
ghlog denoland/deno -a --name "Deno 1.40"
```

### Advanced CLI Usage

```bash
# Using GitHub token for private repos
ghlog owner/private-repo --auth ghp_1234567890abcdef

# Custom date and detailed release info
ghlog owner/repo -v v2.1.0 -n "Amazing Release" -d "2024-01-15"

# Filter commits by patterns
ghlog owner/repo --include-patterns "SECURITY|BUG" --exclude-patterns "wip|draft"

# Filter by scopes
ghlog owner/repo --include-scopes "ui,api" --exclude-scopes "tests,docs"

# Include non-conventional commits
ghlog owner/repo --include-non-conventional
```

## 🔍 Conventional Commits Support

`ghlog` automatically categorizes commits based on Conventional Commits specification:

- `feat:` → New Features 🚀
- `fix:` → Bug Fixes 🐛
- `docs:` → Documentation 📚
- `style:` → Code Style 🎨
- `refactor:` → Refactoring ♻️
- `perf:` → Performance 💨
- `test:` → Tests 🔬
- `build:` → Build System 👷
- `ci:` → CI/CD ✔️
- `chore:` → Chores ✏️
- `revert:` → Reverts ⏪

### Breaking Changes

- `feat!:` or `fix!:` → Breaking Changes 💥
- `BREAKING CHANGE:` in commit body → Breaking Changes 💥

## 🔒 Authentication

For private repositories or to avoid rate limits, provide a GitHub token:

```bash
# CLI
ghlog owner/private-repo --auth ghp_your_token_here

# Environment variable
export GITHUB_TOKEN=ghp_your_token_here
ghlog owner/private-repo
```

## 📊 Output Example

```
# Changelog

**feat:** Add dark mode support ([a1b2c3d](https://github.com/owner/repo/commit/a1b2c3d))
**feat:** Implement user authentication ([e4f5g6h](https://github.com/owner/repo/commit/e4f5g6h))
**fix:** Resolve memory leak in component ([i7j8k9l](https://github.com/owner/repo/commit/i7j8k9l))

**Full changelog**: https://github.com/owner/repo/compare/v1.0.0..v1.1.0
```

## 🤝 Contributing

Contributions are welcome! Please feel free to submit issues and pull requests.

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
