# Match the browser bundled with the locked Playwright release. The nixpkgs
# driver uses a different revision, which changes the byte-exact screenshots.
{ pkgs }:
let
  inherit (pkgs) stdenv lib;
  version = "160.0.8195.19";
  revision = "1259";
  platform =
    {
      aarch64-darwin = "mac-arm64";
      x86_64-linux = "linux64";
      aarch64-linux = "linux-arm64";
    }
    .${stdenv.hostPlatform.system};
  archive = "chrome-headless-shell-${platform}";
in
stdenv.mkDerivation {
  pname = "cubing-chromium-headless-shell";
  inherit version;
  src = pkgs.fetchurl {
    url = "https://storage.googleapis.com/chrome-for-testing-public/${version}/${platform}/${archive}.zip";
    hash =
      {
        mac-arm64 = "sha256-s9P2eTBRZN4VFBrm1H7ndoSuryffGDheDlEWAeOMo9o=";
        linux64 = "sha256-CAmSi32J//X7sPE1r9k7lQvo1CYGMe2oP5q3vaI+Xis=";
        linux-arm64 = "sha256-7UWbaW7Q+FThn6y9fyMbIoLx1wf+DEjRU+i6TocshGs=";
      }
      .${platform};
  };
  nativeBuildInputs = [
    pkgs.unzip
  ]
  ++ lib.optionals stdenv.hostPlatform.isLinux [
    pkgs.autoPatchelfHook
    pkgs.patchelfUnstable
  ];
  buildInputs = lib.optionals stdenv.hostPlatform.isLinux (
    with pkgs;
    [
      alsa-lib
      at-spi2-atk
      expat
      glib
      libxcomposite
      libxdamage
      libxfixes
      libxrandr
      libgbm
      libgcc
      libxkbcommon
      nspr
      nss
    ]
  );
  dontStrip = true;
  installPhase = ''
    dest="$out/chromium_headless_shell-${revision}"
    mkdir -p "$dest"
    cp -R . "$dest/${archive}"
    test -x "$dest/${archive}/chrome-headless-shell"
  '';
}
