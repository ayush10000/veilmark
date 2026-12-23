# SPDX-License-Identifier: Apache-2.0
import os
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "integrations/python"))
from veilmark_client import Veilmark, GatewayError

url, key = sys.argv[1], os.environ["VM_TEST_CLIENT"]
if sys.platform == "win32":
    # Exercise actual HTTP framing through a local named pipe on restricted Windows runners.
    import http.client
    import io
    pipe = url

    class Pipe:
        def __init__(self):
            self.file = open(pipe, "r+b", buffering=0)

        def sendall(self, data):
            assert self.file.write(data) == len(data)

        def makefile(self, mode):
            return io.BufferedReader(self.file)

        def close(self):
            self.file.close()

    def connect(connection):
        connection.sock = Pipe()

    http.client.HTTPConnection.connect = connect
    url = "http://127.0.0.1"

client = Veilmark(url, key, "demo")
assert client.chat("Email demo@example.org.") == "Email [EMAIL_1]."
assert client.inspect("Email demo@example.org.") == "Email [EMAIL_1]."
assert client.evaluate("My OTP is 123456.") == {"decision": "blocked", "counts": {}}
for method in (client.chat, client.inspect):
    try:
        method("My OTP is 123456.")
        raise AssertionError("expected block")
    except GatewayError as e:
        assert e.status == 403 and e.code == "input_blocked"
for origin in ("http://public.invalid", "https://user@public.invalid", "https://public.invalid/path"):
    try:
        Veilmark(origin, key, "demo")
        raise AssertionError("unsafe URL")
    except ValueError:
        pass
print("Python gateway client passed")
