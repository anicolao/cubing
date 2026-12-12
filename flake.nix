{
  description = "Cubing – Bluetooth speedcubing trainer";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";

  outputs =
    { nixpkgs, ... }:
    let
      systems = [
        "aarch64-darwin"
        "x86_64-linux"
        "aarch64-linux"
      ];
      perSystem = nixpkgs.lib.genAttrs systems (
        system: import ./nix/project.nix { pkgs = nixpkgs.legacyPackages.${system}; }
      );
    in
    {
      packages = builtins.mapAttrs (_: project: { default = project.app; }) perSystem;
      apps = builtins.mapAttrs (system: project: {
        default = {
          type = "app";
          meta.description = project.app.meta.description;
          program =
            let
              pkgs = nixpkgs.legacyPackages.${system};
            in
            if pkgs.stdenv.hostPlatform.isDarwin then
              # LaunchServices associates the Bluetooth prompt with Cubing.app.
              toString (
                pkgs.writeShellScript "cubing" ''
                  exec /usr/bin/open -W "${project.app}/Applications/Cubing.app" --args "$@"
                ''
              )
            else
              pkgs.lib.getExe project.app;
        };
      }) perSystem;
      checks = builtins.mapAttrs (_: project: { inherit (project) app; }) perSystem;
      devShells = builtins.mapAttrs (system: project: {
        default = project.shell;
        firebase = import ./nix/firebase.nix { pkgs = nixpkgs.legacyPackages.${system}; };
      }) perSystem;
    };
}
