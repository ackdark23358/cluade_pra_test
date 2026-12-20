# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Practice repository (`ackdark23358/cluade_pra_test` on GitHub; note the repo name is spelled `cluade`, not `claude`). It currently holds a single static test page, `index.html`, with inline CSS and JavaScript: a counter (+ / − / reset) and a name greeting form. There is no build step, package manager, linter or test suite.

## Running

Open the page in the default browser. From the Bash tool or a `!` command, use forward slashes, because Bash strips backslashes from Windows paths:

```
start index.html
start C:/cluade_pra_test/index.html
```

## GitHub labels

The repo uses prefixed labels for issues and PRs, alongside GitHub's defaults:

- `area: frontend`, `area: backend`
- `complexity: hard`, `complexity: medium`, `complexity: easy`
- `type: docs`, `type: feature`, `type: test`

Example: `gh issue create --title "..." --body "..." --label "area: frontend,type: feature"`
