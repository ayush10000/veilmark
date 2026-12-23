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

# Test-only signers for separate trusted services. No real users or tools.
import hashlib
import hmac
import json
import time
import uuid


def sign(operation, raw):
    nonce = str(uuid.uuid4())
    expiry = int(time.time()) + 30
    claims = ["support", operation, "billing", "in", "demo", expiry, nonce]
    key = os.environ[{"propose": "VM_GRANT", "decide": "VM_APPROVE"}[operation]]
    msg = json.dumps(claims, separators=(",", ":")).encode() + b"\n" + raw
    tag = hmac.new(key.encode(), msg, hashlib.sha256).hexdigest()
    return f"billing.{expiry}.{nonce}.{tag}"


actions = Veilmark(url, os.environ["VM_APP"], "demo", grant=sign)
identity = dict(subject=str(uuid.uuid4()), session=str(uuid.uuid4()), role="customer")
p = actions.propose(**identity, text="Refund demo@bank.", tools=["prepare_refund"],
                    amount_minor=25000, currency="INR")
assert p["review"]["args"] == {"recipient": "demo@bank"}
assert actions.decide(**identity, proposal_id=p["id"], decision="approve") == "completed"
print("Python signed action round trip passed")
