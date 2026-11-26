export LD_LIBRARY_PATH=$(python -c 'import os, nvidia.cublas.lib, nvidia.cudnn.lib; print(list(nvidia.cublas.lib.__path__)[0] + os.pathsep + list(nvidia.cudnn.lib.__path__)[0])'):$LD_LIBRARY_PATH
