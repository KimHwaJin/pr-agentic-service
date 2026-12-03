# Isolation check, step 1: run with user A's key.
#   python scripts/executor_run.py --base ... --key <A key> \
#       --file scripts/isolation/a_make.py
# Leaves a variable and a file in every place a kernel can usually write.
# Note the "wrote:" paths for b_peek.py (EXTRA).
import getpass
import os
import pathlib
import socket
import tempfile

secret = "SECRET-OF-A-12345"
print(
    "host:",
    socket.gethostname(),
    "| user:",
    getpass.getuser(),
    "| pid:",
    os.getpid(),
)
print("cwd :", os.getcwd())
print("home:", pathlib.Path.home())

for folder in [os.getcwd(), str(pathlib.Path.home()), tempfile.gettempdir()]:
    path = os.path.join(folder, "a_secret.txt")
    try:
        with open(path, "w") as f:
            f.write(secret)
        print("wrote:", path)
    except Exception as e:
        print("write failed:", folder, "|", type(e).__name__, e)
