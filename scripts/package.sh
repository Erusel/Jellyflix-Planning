#!/usr/bin/env bash
# Compile le plugin pour les deux familles de Jellyfin et prépare les zips à publier.
#   ./scripts/package.sh 1.0.0
# Résultat dans dist/ :
#   jellyflix-<cle>_1.0.0.11.zip  → Jellyfin 10.11 (net9.0)
#   jellyflix-<cle>_1.0.0.12.zip  → Jellyfin 12.x  (net10.0)
# Chaque zip contient la DLL et un meta.json (pour une installation à la main).
set -euo pipefail

VERSION="${1:?Indique la version, par exemple : ./scripts/package.sh 1.0.0}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

meta() { node -p "require('./plugin.json')['$1']"; }
NAME="$(meta name)"
KEY="$(meta key)"
ASSEMBLY="$(meta assembly)"
PROJECT="src/${ASSEMBLY}.csproj"
STAMP="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

rm -rf build dist
mkdir -p dist

# version Jellyfin.Controller : suffixe de version : targetAbi
for target in "10.11.0:11:10.11.0.0" "12.0.0:12:12.0.0.0"; do
  IFS=: read -r jellyfin rev abi <<< "$target"
  full="${VERSION}.${rev}"
  out="build/${rev}"
  echo "==> ${NAME} ${full} (Jellyfin ${jellyfin})"
  dotnet build "$PROJECT" -c Release -nologo -v q \
    -p:JellyfinVersion="$jellyfin" -p:Version="$full" -o "$out/bin"

  mkdir -p "$out/zip"
  cp "$out/bin/${ASSEMBLY}.dll" "$out/zip/"
  FULL="$full" ABI="$abi" STAMP="$STAMP" node -e '
    const p = require("./plugin.json");
    const meta = {
      category: p.category, changelog: "", description: p.description, guid: p.guid, name: p.name,
      overview: p.overview, owner: p.owner, targetAbi: process.env.ABI, timestamp: process.env.STAMP,
      version: process.env.FULL, status: "Active", autoUpdate: true, imagePath: "", assemblies: []
    };
    require("fs").writeFileSync(process.argv[1], JSON.stringify(meta, null, 2) + "\n");
  ' "$out/zip/meta.json"
  (cd "$out/zip" && zip -q -X "../../../dist/jellyflix-${KEY}_${full}.zip" ./*)
done

ls -l dist
