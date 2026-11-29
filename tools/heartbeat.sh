#!/usr/bin/env bash
# Usage: tools/heartbeat.sh "<task description>" [running|idle]
# Writes .heartbeat (gitignored) read by the Windows watchdog (tools/watchdog/).
cd "$(dirname "$0")/.." || exit 1
status="${2:-running}"
task="${1:-$(cat .heartbeat 2>/dev/null | python3 -c 'import json,sys;print(json.load(sys.stdin).get("task",""))' 2>/dev/null)}"
python3 -c 'import json,sys,datetime;print(json.dumps({"status":sys.argv[1],"task":sys.argv[2],"at":datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")},ensure_ascii=False))' "$status" "$task" > .heartbeat
