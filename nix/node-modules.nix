{ pkgs, nodejs }:
let
  lock = pkgs.lib.importJSON ../package-lock.json;
  e2e = lock.packages."node_modules/@anicolao/e2e";
  rev = pkgs.lib.last (pkgs.lib.splitString "#" e2e.resolved);
in
pkgs.importNpmLock.buildNodeModules {
  inherit nodejs;
  npmRoot = ../.;
  # Fetch the public source at npm's locked revision without SSH credentials.
  # npm's integrity field describes the prepared package, not the source.
  packageLock = lock // {
    packages = lock.packages // {
      "node_modules/@anicolao/e2e" = e2e // {
        resolved = "https://github.com/anicolao/e2e/archive/${rev}.tar.gz";
        integrity = "sha512-MDd9sh0OaTvXwAsO7tLnIaQoUgTYpqGDRFolql4unRSAce0xqq+VrWVAz5+tdrOC3VVCn07pvTBLqELjxWm0gg==";
      };
    };
  };
  derivationArgs.postInstall = ''
    cd "$out/node_modules/@anicolao/e2e"
    "$out/node_modules/.bin/tsc" -p tsconfig.build.json
  '';
}
