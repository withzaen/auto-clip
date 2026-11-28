#!/usr/bin/env bash
# clip.sh: the whole pipeline from the terminal
set -e
cd $(dirname $0)
source .venv/bin/activate
source env.sh
python transcribe.py "$1"
python find_moments.py "$1"
python render.py "$1" $2 $3
