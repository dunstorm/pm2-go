#!/usr/bin/env sh
set -eu

REPO="dunstorm/pm2-go"
BINARY="pm2-go"
VERSION="${PM2_GO_VERSION:-latest}"

log() {
  printf '%s\n' "$*"
}

err() {
  printf 'error: %s\n' "$*" >&2
  exit 1
}

detect_os() {
  os="$(uname -s | tr '[:upper:]' '[:lower:]')"
  case "$os" in
    linux|darwin) printf '%s' "$os" ;;
    *) err "unsupported operating system: $os (supported: linux, darwin)" ;;
  esac
}

detect_arch() {
  arch="$(uname -m)"
  case "$arch" in
    x86_64|amd64) printf 'amd64' ;;
    arm64|aarch64) printf 'arm64' ;;
    *) err "unsupported architecture: $arch (supported: amd64, arm64)" ;;
  esac
}

download() {
  url="$1"
  dest="$2"
  if command -v curl >/dev/null 2>&1; then
    curl -fsSL "$url" -o "$dest"
  elif command -v wget >/dev/null 2>&1; then
    wget -qO "$dest" "$url"
  else
    err "curl or wget is required to download $BINARY"
  fi
}

sha256_file() {
  file="$1"
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$file" | awk '{print $1}'
  else
    printf ''
  fi
}

resolve_install_dir() {
  if [ -n "${INSTALL_DIR:-}" ]; then
    printf '%s' "$INSTALL_DIR"
    return
  fi
  if [ -w "/usr/local/bin" ]; then
    printf '/usr/local/bin'
  else
    printf '%s/.local/bin' "$HOME"
  fi
}

OS="$(detect_os)"
ARCH="$(detect_arch)"
ASSET="${BINARY}_${OS}_${ARCH}"
INSTALL_DIR="$(resolve_install_dir)"

if [ "$VERSION" = "latest" ]; then
  BASE_URL="https://github.com/${REPO}/releases/latest/download"
else
  case "$VERSION" in
    v*) TAG="$VERSION" ;;
    *) TAG="v$VERSION" ;;
  esac
  BASE_URL="https://github.com/${REPO}/releases/download/${TAG}"
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT INT TERM

log "Downloading ${ASSET} from ${BASE_URL}..."
download "${BASE_URL}/${ASSET}" "${TMP_DIR}/${BINARY}"

if download "${BASE_URL}/checksums.txt" "${TMP_DIR}/checksums.txt" 2>/dev/null; then
  EXPECTED="$(awk -v name="$ASSET" '$2 == name { print $1; exit }' "${TMP_DIR}/checksums.txt")"
  ACTUAL="$(sha256_file "${TMP_DIR}/${BINARY}")"
  if [ -n "$EXPECTED" ] && [ -n "$ACTUAL" ]; then
    if [ "$EXPECTED" != "$ACTUAL" ]; then
      err "checksum verification failed for ${ASSET}"
    fi
    log "Checksum verified."
  fi
fi

mkdir -p "$INSTALL_DIR"
chmod +x "${TMP_DIR}/${BINARY}"
mv "${TMP_DIR}/${BINARY}" "${INSTALL_DIR}/${BINARY}"

log "Installed ${BINARY} to ${INSTALL_DIR}/${BINARY}"
case ":${PATH}:" in
  *":${INSTALL_DIR}:"*) ;;
  *)
    log ""
    log "Add ${INSTALL_DIR} to your PATH:"
    log "  export PATH=\"${INSTALL_DIR}:\$PATH\""
    ;;
esac

log ""
log "Get started:"
log "  pm2-go start --name api python3 app.py"
log "  pm2-go ls"
log "  pm2-go web"
