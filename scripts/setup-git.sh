#!/bin/sh
# Git reads repository-wide ignore rules from the clone's info/exclude file.
set -eu
cd "$(git rev-parse --show-toplevel)"
exclude=$(git rev-parse --git-path info/exclude)
mkdir -p "$(dirname "$exclude")"
touch "$exclude"
while IFS= read -r pattern; do
    if ! grep -Fxq -- "$pattern" "$exclude"; then
        printf '\n%s\n' "$pattern" >> "$exclude"
    fi
done < config/gitignore
