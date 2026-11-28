#!/usr/bin/env bash
# process.sh: transcribe and find moments (no render)
set -e
cd $(dirname $0)
source .venv/bin/activate
source env.sh
python transcribe.py "$1"
python find_moments.py "$1"
