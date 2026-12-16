# Enter from the repository root: nix-shell scripts/render-map/shell.nix
# Pin Blender's minor version: the deterministic renderer requires Blender 4.3.
let
  pkgs = import (builtins.fetchTarball {
    url = "https://github.com/NixOS/nixpkgs/archive/cc46eef84e17b5bc6b189a9c61a7d3e45993f025.tar.gz";
    sha256 = "1f9ppzafiag9zaa7nbvxi1pfgczlyzip23dxq40y7ryfnndladkw";
  }) {};
in
assert pkgs.lib.versions.majorMinor pkgs.blender.version == "4.3";
pkgs.mkShell {
  packages = [
    pkgs.blender
    (pkgs.python3.withPackages (ps: [ ps.numpy ps.pillow ps.pyyaml ]))
  ];
}
