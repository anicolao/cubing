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
      checks = builtins.mapAttrs (_: project: { inherit (project) app; }) perSystem;
      devShells = builtins.mapAttrs (_: project: { default = project.shell; }) perSystem;
    };
}
