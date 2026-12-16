{ pkgs }:
let
  inherit (pkgs) lib stdenv;
  inherit (stdenv.hostPlatform) isDarwin isLinux;
  manifest = lib.importJSON ../package.json;
  nodejs = pkgs.nodejs_24;
  modules = import ./node-modules.nix { inherit pkgs nodejs; };
  cargoDeps = pkgs.rustPlatform.importCargoLock { lockFile = ../src-tauri/Cargo.lock; };

  nativeLibraries = [
    pkgs.sqlite
  ]
  ++ lib.optionals isLinux (
    with pkgs;
    [
      dbus
      gtk3
      webkitgtk_4_1
      libsoup_3
      librsvg
      glib-networking
    ]
  );

  frontend = pkgs.stdenvNoCC.mkDerivation {
    pname = "cubing-web";
    inherit (manifest) version;
    src = lib.fileset.toSource {
      root = ../.;
      fileset = lib.fileset.unions [
        ../src
        ../src-tauri/firebase-config.json
        ../static
        ../package.json
        ../vite.config.ts
        ../tsconfig.json
        ../data/fridrich-last-layer.json
        ../tests/fridrich.test.ts
        ../tests/puzzle.test.ts
        ../tests/optimizer.test.ts
        ../tests/roux.ts
        ../tests/relay.test.ts
        ../tests/robot-plan.test.ts
        ../tests/scramble.test.ts
        ../tests/spaced.test.ts
        ../tests/course.test.ts
      ];
    };
    nativeBuildInputs = [
      nodejs
      pkgs.importNpmLock.hooks.linkNodeModulesHook
    ];
    npmDeps = modules;
    buildPhase = ''
      npm run build
      npm test
    '';
    installPhase = ''
      test -s build/index.html
      mv build "$out"
    '';
  };
in
{
  app = pkgs.rustPlatform.buildRustPackage (
    {
      pname = manifest.name;
      inherit (manifest) version;
      inherit cargoDeps;
      src = ../src-tauri;
      nativeBuildInputs = [
        pkgs.pkg-config
      ]
      ++ lib.optionals isLinux [ pkgs.wrapGAppsHook3 ]
      ++ lib.optionals isDarwin [
        pkgs.python3
        pkgs.rcodesign
      ];
      buildInputs = nativeLibraries;
      # Embed the static build instead of connecting to the Vite dev server.
      buildFeatures = [ "tauri/custom-protocol" ];
      postPatch = ''
        ln -s ${frontend} ../build
      '';

      postInstall =
        if isDarwin then
          ''
            contents="$out/Applications/Cubing.app/Contents"
            mkdir -p "$contents/MacOS" "$contents/Resources"
            mv "$out/bin/cubing-trainer" "$contents/MacOS/"
            ln -s "$contents/MacOS/cubing-trainer" "$out/bin/cubing-trainer"
            cp icons/icon.icns "$contents/Resources/"
            # Retain the Bluetooth usage descriptions required by CoreBluetooth.
            python3 - "$contents/Info.plist" <<'PY'
            import json, plistlib, sys
            with open("Info.plist", "rb") as source:
                info = plistlib.load(source)
            with open("tauri.conf.json") as source:
                config = json.load(source)
            info.update(CFBundleIdentifier=config["identifier"], CFBundlePackageType="APPL",
                        CFBundleName=config["productName"], CFBundleExecutable="cubing-trainer",
                        CFBundleIconFile="icon.icns", NSHighResolutionCapable=True,
                        CFBundleVersion=config["version"], CFBundleShortVersionString=config["version"])
            with open(sys.argv[1], "wb") as dest:
                plistlib.dump(info, dest)
            PY
          ''
        else
          ''
            install -Dm644 icons/icon.png "$out/share/icons/hicolor/512x512/apps/cubing-trainer.png"
          '';
      meta = {
        description = "Bluetooth speedcubing trainer";
        homepage = "https://github.com/anicolao/cubing";
        license = lib.licenses.gpl3Only;
        mainProgram = manifest.name;
      };
    }
    // lib.optionalAttrs isLinux {
      preFixup = ''
        gappsWrapperArgs+=(--prefix PATH : "${lib.makeBinPath [ pkgs.xdg-utils ]}")
      '';
    }
    // lib.optionalAttrs isDarwin {
      # Seal the bundle after Nix has stripped the binary and fixed library paths.
      postFixup = ''
        rcodesign sign "$out/Applications/Cubing.app"
      '';
    }
  );

  shell = pkgs.mkShell {
    packages = with pkgs; [
      nodejs
      cargo
      rustc
      rustfmt
      clippy
      pkg-config
      git
      importNpmLock.hooks.linkNodeModulesHook
    ] ++ lib.optionals isLinux [ pkgs.xdg-utils ];
    buildInputs = nativeLibraries;
    npmDeps = modules;
    PLAYWRIGHT_BROWSERS_PATH = import ./playwright.nix { inherit pkgs; };
    CARGO_HOME = pkgs.writeTextDir "config.toml" ''
      [source.crates-io]
      replace-with = "vendored-sources"
      [source.vendored-sources]
      directory = "${cargoDeps}"
      [net]
      offline = true
    '';
  };
}
