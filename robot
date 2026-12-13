#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
case "${1:-}" in
    ""|-h|--help)
        echo 'Usage: ./robot ROBOT_NAME | --scan | --dry-run'
        echo 'Example: ./robot GAN-901e'
        echo 'Clockwise f r b l d or 1 2 3 4 5. Inverse F R B L D or ! @ # $ %. Quit q.'
        exit 0 ;;
    --scan) set -- scan ;;
    *) set -- manual "$@" ;;
esac
exec nix develop -c cargo run --quiet --locked --manifest-path src-tauri/Cargo.toml --example gan_robot -- "$@"
