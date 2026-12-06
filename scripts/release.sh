#!/usr/bin/env bash
# Publica una versión nueva de Nyxtra.
#
#   scripts/release.sh 0.2.0
#
# 1. Cambia la versión en package.json, Cargo.toml y tauri.conf.json.
# 2. Pasa lo que haya en "Sin publicar" del CHANGELOG a la versión nueva.
# 3. Hace el commit "chore(release): v0.2.0" y crea la etiqueta v0.2.0.
#
# Al subir la etiqueta (git push --follow-tags), GitHub Actions compila los
# instaladores .deb y .exe y los adjunta a la Release.
set -euo pipefail

version="${1:-}"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Uso: $0 X.Y.Z   (por ejemplo: $0 0.2.0)" >&2
  exit 1
fi
cd "$(dirname "$0")/.."

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Hay cambios sin commit. Haz commit o descártalos antes de publicar." >&2
  exit 1
fi
if git rev-parse "v$version" >/dev/null 2>&1; then
  echo "La etiqueta v$version ya existe." >&2
  exit 1
fi

today="$(date +%Y-%m-%d)"

python3 - "$version" "$today" <<'EOF'
import json, re, sys
version, today = sys.argv[1], sys.argv[2]

def edit(path, fn):
    with open(path, encoding="utf-8") as f:
        text = f.read()
    new = fn(text)
    if new == text:
        sys.exit(f"No se encontró la versión en {path}")
    with open(path, "w", encoding="utf-8") as f:
        f.write(new)

edit("package.json", lambda t: re.sub(r'("version":\s*")[^"]+(")', rf'\g<1>{version}\2', t, count=1))
edit("package-lock.json", lambda t: re.sub(r'("version":\s*")[^"]+(")', rf'\g<1>{version}\2', t, count=2))
edit("src-tauri/tauri.conf.json", lambda t: re.sub(r'("version":\s*")[^"]+(")', rf'\g<1>{version}\2', t, count=1))
edit("src-tauri/Cargo.toml", lambda t: re.sub(r'(?m)^(version\s*=\s*")[^"]+(")', rf'\g<1>{version}\2', t, count=1))

def changelog(t):
    t = t.replace("## [Sin publicar]\n", f"## [Sin publicar]\n\n## [{version}] - {today}\n", 1)
    prev = re.search(r"\[Sin publicar\]: .*/compare/(v[^.]+\.[^.]+\.[^.]+)\.\.\.HEAD", t)
    base = prev.group(1) if prev else None
    t = re.sub(r"\[Sin publicar\]: (.*/compare/)v[^.]+\.[^.]+\.[^.]+\.\.\.HEAD",
               rf"[Sin publicar]: \g<1>v{version}...HEAD", t, count=1)
    link = (f"[{version}]: https://github.com/riveoca/nyxtra/compare/{base}...v{version}"
            if base else f"[{version}]: https://github.com/riveoca/nyxtra/releases/tag/v{version}")
    return t.rstrip("\n") + "\n" + link + "\n"
edit("CHANGELOG.md", changelog)
for readme in ("README.md", "README.en.md"):
    edit(readme, lambda t: re.sub(r"Nyxtra_\d+\.\d+\.\d+_", f"Nyxtra_{version}_", t))
EOF

# Mantener Cargo.lock al día con la versión nueva.
(cd src-tauri && cargo update -p nyxtra --offline >/dev/null 2>&1 || true)

git add package.json package-lock.json src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/tauri.conf.json CHANGELOG.md README.md README.en.md
git commit -m "chore(release): v$version"
git tag -a "v$version" -m "Nyxtra v$version"

echo "Listo. Para publicarla:  git push --follow-tags"
