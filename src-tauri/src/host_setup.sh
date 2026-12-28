# Puts a paperbank as new as the app into the home folder of an ssh host, beside whatever is there, and has it serve the user's library. Piped to `bash -ls` over the app's ssh connection (src/ssh.rs), after lines that set VERSION, SOURCE and ASKED. The app reads the lines that start with "paperbank-" and, last, the answer of `paperbank serve --for-app` (src/paperbank/hosting.py). Each version has a folder of its own in ~/.local/share/paperbank, made whole under another name first; `current` points to the newest.
set -eu
main() {
  home="$HOME/.local/share/paperbank"
  kind=step
  for program in "$home/current/bin/paperbank" "$(command -v paperbank || true)"; do
    if new_enough "$program"; then serve; fi
  done
  if [ -e "$home/current" ] || [ -e "$home/env" ] || command -v paperbank > /dev/null; then kind=update; fi
  program="$home/$VERSION/bin/paperbank"
  if ! new_enough "$program"; then
    install
  fi
  ln -sfn "$VERSION" "$home/current"
  serve
}

say() {
  echo "paperbank-$kind $1"
}

new_enough() {
  [ -x "$1" ] || return 1
  has=$("$1" --version < /dev/null 2> /dev/null) || return 1
  case "$has" in [0-9]*.[0-9]*.[0-9]*) ;; *) return 1 ;; esac
  [ "$(printf '%s\n' "$has" "$VERSION" | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)" = "$has" ]
}

serve() {
  exec "$program" serve --for-app "$ASKED" < /dev/null
}

install() {
  new="$home/new-$$"
  mkdir -p "$home/python"
  if [ -d "$home/sent" ]; then
    install_sent
  else
    install_from_internet
  fi
  if ! new_enough "$new/bin/paperbank"; then
    echo "the paperbank that was installed is not version $VERSION" >&2
    exit 1
  fi
  if new_enough "$program"; then
    rm -rf "$new"  # another window was quicker
  else
    rm -rf "$home/$VERSION"
    mv "$new" "$home/$VERSION"
  fi
}

# What the app fetched for a host without internet and sent into $home/sent: a Python and the packages.
install_sent() {
  say "installing paperbank"
  for each in "$home"/sent/python/*; do
    [ -e "$home/python/${each##*/}" ] || mv "$each" "$home/python/"
  done
  chmod +x "$home"/python/*/bin/*
  for python in "$home"/python/*/bin/python3.12; do break; done
  "$python" -m venv --without-pip "$new"
  rm -rf "$new/lib/python3.12/site-packages"
  mv "$home/sent/site" "$new/lib/python3.12/site-packages"
  printf '#!/bin/sh\nexec "$(dirname "$(realpath "$0")")/python" -m paperbank.cli.main "$@"\n' > "$new/bin/paperbank"
  chmod +x "$new/bin/paperbank"
  rm -rf "$home/sent"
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
    say "downloading the Python installer"
    from="https://github.com/astral-sh/uv/releases/latest/download/uv-$build.tar.gz"
    if ! { curl -fsSL --connect-timeout 15 --retry 1 -o "$home/uv.tar.gz" "$from" || wget -q -T 15 -t 2 -O "$home/uv.tar.gz" "$from"; }; then
      rm -f "$home/uv.tar.gz"
      echo "paperbank-cannot internet $build"
      exit 0
    fi
    tar -xzf "$home/uv.tar.gz" -C "$home/uv" --strip-components=1
    rm -f "$home/uv.tar.gz"
  fi
  say "setting up Python"
  "$home/uv/uv" venv --quiet --seed --relocatable --python 3.12 "$new" < /dev/null
  say "installing paperbank"
  "$home/uv/uv" pip install --quiet --python "$new/bin/python" "paperbank[pymupdf,cite] @ $SOURCE/tags/v$VERSION.tar.gz" < /dev/null 2> /dev/null ||
    "$home/uv/uv" pip install --quiet --python "$new/bin/python" "paperbank[pymupdf,cite] @ $SOURCE/heads/main.tar.gz" < /dev/null
}

main
