"""Terminal für den Arbeitsplatz: startet eine Login-Shell in einem Pseudo-Terminal.

Ein- und Ausgabe laufen über stdin und stdout, Größenänderungen kommen als JSON-Zeilen
über Dateideskriptor 3. So braucht der Dienst keine nativen Node-Module.
"""

import fcntl
import json
import os
import pty
import select
import signal
import struct
import sys
import termios


def write_all(fd, data):
    while data:
        written = os.write(fd, data)
        data = data[written:]


def resize(fd, cols, rows):
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, cols, 0, 0))


def main():
    cols, rows = int(sys.argv[1]), int(sys.argv[2])
    pid, fd = pty.fork()
    if pid == 0:
        os.environ["TERM"] = "xterm-256color"
        os.environ.pop("PAGER", None)
        os.execvp("bash", ["bash", "-l"])
    resize(fd, cols, rows)
    sources = [fd, 0, 3]
    control = b""
    while True:
        ready, _, _ = select.select(sources, [], [])
        if fd in ready:
            try:
                data = os.read(fd, 65536)
            except OSError:
                break
            if not data:
                break
            write_all(1, data)
        if 0 in ready:
            data = os.read(0, 65536)
            if not data:
                break
            write_all(fd, data)
        if 3 in ready:
            data = os.read(3, 4096)
            if not data:
                sources.remove(3)
                continue
            control += data
            while b"\n" in control:
                line, control = control.split(b"\n", 1)
                try:
                    message = json.loads(line)
                    resize(fd, int(message["cols"]), int(message["rows"]))
                    os.kill(pid, signal.SIGWINCH)
                except (ValueError, KeyError, OSError):
                    pass
    try:
        os.kill(pid, signal.SIGHUP)
        os.waitpid(pid, 0)
    except OSError:
        pass


if __name__ == "__main__":
    main()
