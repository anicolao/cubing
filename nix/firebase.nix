{ pkgs }:
let
  # Match firebase-tools/lib/emulator/downloadableEmulatorInfo.json.
  emulator = name: sha256: {
    inherit name;
    path = pkgs.fetchurl {
      url = "https://storage.googleapis.com/firebase-preview-drop/emulator/${name}";
      inherit sha256;
    };
  };
in
pkgs.mkShellNoCC {
  packages = with pkgs; [
    firebase-tools
    jdk21_headless
    nodejs_24
  ];
  FIREBASE_TOOLS_LIB = "${pkgs.firebase-tools}/lib/node_modules/firebase-tools/lib";
  FIREBASE_EMULATORS_PATH = pkgs.linkFarm "cubing-emulators" [
    (emulator "cloud-firestore-emulator-v1.22.0.jar"
      "9b6498b7f62714d67f48f59b3818883cd682dbcd46b9f59511de81c97bb5166c")
    (emulator "firebase-database-emulator-v4.11.2.jar"
      "b70d99344caf17c98b6f910fa8f6edf32a7c016cb1035e8915f70d38901eb97f")
  ];
}
