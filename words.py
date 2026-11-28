# words.py
import sys
from pathlib import Path

import engine

plan = engine.build_plan(Path(sys.argv[1]), int(sys.argv[2]))
print('  '.join('{}:{}'.format(w['i'], w['text']) for w in plan['words']))
