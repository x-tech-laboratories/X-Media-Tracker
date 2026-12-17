# X-Movies as X-App's Nix lib builds it; the flake and shell.nix both read it.
{
  name = "x-movies";
  display_name = "X-Movies";
  env_prefix = "X_MOVIES";
  src = ../.;
  description = "Movies and TV shows to watch, synced through your own server";
  module_description = "a web app for tracking movies and TV shows that its devices sync with";
  desktop_comment = "Movies and TV shows to watch";
  desktop_categories = [ "AudioVideo" "Utility" ];
  port = 7750;
  # The daemon's libp2p sync port, TCP and UDP, which the module's syncPort defaults to and openFirewall opens.
  sync_port = 27751;
  database_file = "movies.db";
  sync_example = "https://movies.example.org/api/";
  # The server keeps its plugins beside its data, as it always has.
  server_config = dir: { plugins_folder = "${dir}/plugins"; };
}
