# X-Media-Tracker as X-App's Nix lib builds it; the flake and shell.nix both read it.
{
  name = "x-media-tracker";
  display_name = "X-Media-Tracker";
  env_prefix = "X_MEDIA_TRACKER";
  src = ../.;
  description = "Movies and TV shows to watch, synced through your own server";
  module_description = "a web app for tracking movies and TV shows that its devices sync with";
  desktop_comment = "Movies and TV shows to watch";
  desktop_categories = [ "AudioVideo" "Utility" ];
  port = 7750;
  # The daemon's libp2p sync port, TCP and UDP, which the module's syncPort defaults to and openFirewall opens.
  sync_port = 27751;
  database_file = "media.db";
  sync_example = "https://media.example.org/api/";
  # The server keeps its plugins beside its data, as it always has.
  server_config = dir: { plugins_folder = "${dir}/plugins"; };
}
