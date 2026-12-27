# Puts paperbank into the home folder of an ssh host, or brings the one it put there to the wanted version. Piped to `bash -ls` over the app's ssh connection (src/ssh.rs), after lines that set VERSION and SOURCE. Lines that start with "paperbank-" are read by the app; everything stays in ~/.local/share/paperbank, but for the config file and the library folder.
set -eu
main() {
  home="$HOME/.local/share/paperbank"
  program="$home/env/bin/paperbank"
  config="${PAPERBANK_CONFIG:-$HOME/.config/paperbank/config.json}"
  theirs=$(command -v paperbank || true)
  [ "$theirs" != "$program" ] || theirs=""
  if [ -n "$theirs" ]; then
    program="$theirs"
  elif [ "$(cat "$home/env/paperbank-app-version" 2>/dev/null || true)" != "$VERSION" ]; then
    install
  fi
  if [ ! -f "$config" ]; then
    echo "paperbank-step making the library"
    mkdir -p "$(dirname "$config")"
    python="$(dirname "$program")/python"
    [ -x "$python" ] || python=python3
    "$python" - "$config" "$([ "$program" = "$theirs" ] || echo pymupdf)" <<'PY'
import json, socket, sys
port = 8890
with socket.socket() as probe:
    if probe.connect_ex(("127.0.0.1", port)) == 0:
        with socket.socket() as free:
            free.bind(("127.0.0.1", 0))
            port = free.getsockname()[1]
settings = {
    "port": port,
}
if sys.argv[2]:
    settings["engine"] = sys.argv[2]
    settings["fallback_engine"] = None
with open(sys.argv[1], "w") as out:
    json.dump(settings, out, indent=2)
PY
    "$program" init --root "$HOME/Documents/paperbank" || { rm -f "$config"; exit 1; }
  fi
  echo "paperbank-done"
}

# What the app fetched for a host without internet and sent into $home/sent: a Python and the packages.
install_sent() {
  echo "paperbank-step installing paperbank"
  rm -rf "$home/python" "$home/env"
  mv "$home/sent/python" "$home/python"
  chmod +x "$home"/python/*/bin/*
  for python in "$home"/python/*/bin/python3.12; do break; done
  "$python" -m venv --without-pip "$home/env"
  rm -rf "$home/env/lib/python3.12/site-packages"
  mv "$home/sent/site" "$home/env/lib/python3.12/site-packages"
  printf '#!%s\nimport sys\nfrom paperbank.cli.main import main\nsys.exit(main())\n' "$home/env/bin/python" > "$program"
  chmod +x "$program"
  rm -rf "$home/sent"
}

install() {
  if [ -d "$home/sent" ]; then
    install_sent
  else
    install_from_internet
  fi
  echo "$VERSION" > "$home/env/paperbank-app-version"
  pkill -u "$(id -u)" -f "^$home/env/bin/python[^ ]* -m paperbank.cli.main serve" || true
}

install_from_internet() {
  case "$(uname -s)-$(uname -m)" in
    Linux-x86_64) build=x86_64-unknown-linux-gnu ;;
    Linux-aarch64) build=aarch64-unknown-linux-gnu ;;
    Linux-ppc64le) build=powerpc64le-unknown-linux-gnu ;;
    Darwin-arm64) build=aarch64-apple-darwin ;;
    Darwin-x86_64) build=x86_64-apple-darwin ;;
    *) echo "paperbank-cannot platform $(uname -s) $(uname -m)"; exit 0 ;;
  esac
  mkdir -p "$home/uv"
  export UV_PYTHON_INSTALL_DIR="$home/python" UV_PYTHON_PREFERENCE=only-managed UV_NO_CACHE=1 UV_NO_CONFIG=1
  if [ ! -x "$home/uv/uv" ]; then
    echo "paperbank-step downloading the Python installer"
    from="https://github.com/astral-sh/uv/releases/latest/download/uv-$build.tar.gz"
    if ! { curl -fsSL --connect-timeout 15 --retry 1 -o "$home/uv.tar.gz" "$from" || wget -q -T 15 -t 2 -O "$home/uv.tar.gz" "$from"; }; then
      rm -f "$home/uv.tar.gz"
      echo "paperbank-cannot internet $build"
      exit 0
    fi
    tar -xzf "$home/uv.tar.gz" -C "$home/uv" --strip-components=1
    rm -f "$home/uv.tar.gz"
  fi
  if [ ! -x "$home/env/bin/python" ]; then
    echo "paperbank-step setting up Python"
    "$home/uv/uv" venv --quiet --seed --python 3.12 "$home/env"
  fi
  echo "paperbank-step installing paperbank"
  "$home/uv/uv" pip install --quiet --python "$home/env/bin/python" --upgrade "paperbank[pymupdf,cite] @ $SOURCE/tags/v$VERSION.tar.gz" 2>/dev/null ||
    "$home/uv/uv" pip install --quiet --python "$home/env/bin/python" --upgrade "paperbank[pymupdf,cite] @ $SOURCE/heads/main.tar.gz"
}

main
