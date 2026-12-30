#!/usr/bin/env bash
# Optional, per-user setup on a single-user engine host.
set -eu
set +x
umask 077
echo 'IPRoyal is optional. Protected reads use paid traffic. Public pages work without it.'
printf 'Configure an IPRoyal exit for this user? [y/N] '
IFS= read -r choice || choice=
case "$choice" in y|Y|yes|Yes|YES) ;; *) echo 'Skipped. Existing settings are unchanged.'; exit 0 ;; esac
if [[ ! -t 0 ]]; then
  echo 'Use an interactive terminal or the engine secret manager.' >&2
  exit 1
fi
saved_tty=$(stty -g)
trap 'stty "$saved_tty"' EXIT
trap 'exit 1' HUP INT TERM
stty -echo
printf 'HTTP(S) proxy URL with percent-encoded credentials (hidden): '
IFS= read -r proxy
stty "$saved_tty"
trap - EXIT HUP INT TERM
printf '\n'
printf '%s' "$proxy" | node --input-type=module -e '
import {readFileSync, mkdirSync, lstatSync, writeFileSync} from "node:fs";
import {homedir} from "node:os";
import {join} from "node:path";
try {
  const raw = readFileSync(0,"utf8");
  const url = new URL(raw);
  if (!/^https?:\/\//i.test(raw) || /[\s\\#?]/.test(raw) || url.pathname !== "/" ||
      !url.username || !url.password || !url.hostname || url.hostname.includes(":")) throw Error();
  const dir = join(homedir(),".config","hypercrawl");
  mkdirSync(dir,{recursive:true,mode:0o700});
  const info = lstatSync(dir);
  if (!info.isDirectory() || info.uid !== process.getuid() || info.mode & 0o022) throw Error();
  const data = "HYPERCRAWL_PROTECTED_PROXY="+url.href+"\nHYPERCRAWL_METERED_PROXY_HOSTS="+url.hostname+"\n";
  writeFileSync(join(dir,"iproyal.env"),data,{flag:"wx",mode:0o600});
  console.log("Saved ~/.config/hypercrawl/iproyal.env. Restart this user’s engine with that file and verify the exit before use.");
} catch (err) {
  console.error(err.code === "EEXIST" ? "iproyal.env already exists. No settings were replaced." : "Check the HTTP(S) URL, encoded username and password, and private configuration directory.");
  process.exitCode=1;
}'
