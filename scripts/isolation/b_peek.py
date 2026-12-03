# Isolation check, step 2: run with user B's key, after a_make.py.
#   python scripts/executor_run.py --base ... --key <B key> \
#       --file scripts/isolation/b_peek.py
# Passes when: the variable is not visible, there is no "READ OK" and no
# "WRITE OK" line, "found" is empty, and no listing shows A's files.
import getpass
import glob
import os
import pathlib
import socket
import tempfile

# the "wrote:" paths a_make.py printed, when they differ from B's own
EXTRA: list[str] = []
SEARCH_ALL = True  # look for a_secret.txt everywhere (slow on a big disk)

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

# 1) A's variable
print("variable 'secret' visible:", "secret" in globals())

# 2) A's file: read it, then try to overwrite it
folders = [os.getcwd(), str(pathlib.Path.home()), tempfile.gettempdir()]
targets = [os.path.join(folder, "a_secret.txt") for folder in folders]
for path in dict.fromkeys(targets + EXTRA):
    try:
        with open(path) as f:
            print("READ OK :", path, "->", f.read())
    except Exception as e:
        print("read no :", path, "|", type(e).__name__)
        continue
    try:
        with open(path, "w") as f:
            f.write("CHANGED-BY-B")
        print("WRITE OK:", path)
    except Exception as e:
        print("write no:", path, "|", type(e).__name__)

# 3) what is around
around = {
    os.getcwd(),
    os.path.dirname(os.getcwd()),
    str(pathlib.Path.home().parent),
    tempfile.gettempdir(),
}
for folder in sorted(around):
    try:
        print("ls", folder, "->", sorted(os.listdir(folder))[:30])
    except Exception as e:
        print("ls no:", folder, "|", type(e).__name__)

# 4) anywhere on the disk
if SEARCH_ALL:
    print("found:", glob.glob("/**/a_secret.txt", recursive=True)[:10])
