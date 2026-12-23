"""Server-side Veilmark HTTP client. Standard library only. Python 3.10+."""
# SPDX-License-Identifier: Apache-2.0
import http.client
import json
import re
from urllib.parse import urlsplit


class GatewayError(Exception):
    def __init__(self, status, code):
        self.status = status
        self.code = code
        super().__init__(f"Veilmark {status} {code}")


class Veilmark:
    def __init__(self, endpoint, key, model, *, timeout=35, grant=None):
        url = urlsplit(endpoint)
        local = url.scheme == "http" and url.hostname in ("127.0.0.1", "::1")
        if not (url.scheme == "https" or local) or not url.hostname or url.username is not None:
            raise ValueError("Use an HTTPS origin or HTTP loopback")
        if url.query or url.fragment or url.path not in ("", "/", "/v1", "/v1/"):
            raise ValueError("Unexpected endpoint path")
        if not re.fullmatch(r"[!-~]{32,512}", key) or not 0 < timeout <= 180:
            raise ValueError("Invalid credentials or timeout")
        self._url, self._key, self._model = url, key, model
        self._timeout, self._grant = timeout, grant

    def _post(self, path, payload, operation):
        raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
        if len(raw) > 131072:
            raise GatewayError(413, "request_too_large")
        headers = {"Content-Type": "application/json", "Authorization": "Bearer " + self._key}
        if self._grant is not None:
            headers["X-Veilmark-Grant"] = self._grant(operation, raw)
        transport = http.client.HTTPSConnection if self._url.scheme == "https" else http.client.HTTPConnection
        conn = transport(self._url.hostname, self._url.port, timeout=self._timeout)
        try:
            conn.request("POST", "/v1/" + path, body=raw, headers=headers)
            reply = conn.getresponse()
            data = reply.read(524289)
            if len(data) > 524288 or reply.getheader("Content-Type", "").split(";")[0].lower() != "application/json":
                raise GatewayError(reply.status, "unexpected_response")
            obj = json.loads(data.decode("utf-8"))
            if not isinstance(obj, dict):
                raise GatewayError(reply.status, "unexpected_response")
            if reply.status != 200:
                error = obj.get("error")
                code = error.get("code") if isinstance(error, dict) else None
                if not isinstance(code, str) or not re.fullmatch("[a-z_]{1,48}", code):
                    code = "request_failed"
                raise GatewayError(reply.status, code)
            return obj
        except (ValueError, OSError, http.client.HTTPException, RecursionError):
            raise GatewayError(0, "gateway_unavailable") from None
        finally:
            conn.close()

    def chat(self, text):
        obj = self._post("chat/completions", {"model": self._model,
                         "messages": [{"role": "user", "content": text}]}, "chat")
        try:
            choice, = obj["choices"]
            msg = choice["message"]
            if choice["finish_reason"] == "stop" and msg["role"] == "assistant" and isinstance(msg["content"], str):
                return msg["content"]
        except (KeyError, TypeError, ValueError):
            pass
        raise GatewayError(502, "unexpected_response")

    def evaluate(self, text):
        result = self._post("evaluate", {"model": self._model,
                            "messages": [{"role": "user", "content": text}]}, "evaluate")
        if result.get("decision") not in ("blocked", "masked", "unchanged") or not isinstance(result.get("counts"), dict):
            raise GatewayError(502, "unexpected_response")
        return result

    def inspect(self, text, source="document"):
        result = self._post("inspect", {"source": source, "text": text}, source)
        if result.get("decision") not in ("masked", "unchanged") or not isinstance(result.get("text"), str):
            raise GatewayError(502, "unexpected_response")
        return result["text"]

    def propose(self, *, subject, session, role, text, tools, amount_minor=None,
                currency=None, disclose_name=None):
        """Trusted backend only. Review may include original recipient data."""
        if self._grant is None:
            raise ValueError("A proposal signer is required")
        data = dict(subject=subject, session=session, role=role, text=text, tools=tools)
        if amount_minor is not None or currency is not None:
            data.update(amountMinor=amount_minor, currency=currency)
        if disclose_name is not None:
            data["discloseName"] = disclose_name
        result = self._post("actions/propose", data, "propose")
        if (result.get("status") != "approval_required" or not isinstance(result.get("id"), str)
                or not isinstance(result.get("review"), dict) or not isinstance(result.get("expiresAt"), int)):
            raise GatewayError(502, "unexpected_response")
        return result

    def decide(self, *, subject, session, role, proposal_id, decision):
        """Call only after the authenticated user has reviewed the exact proposal."""
        if self._grant is None or decision not in ("approve", "reject"):
            raise ValueError("An explicit decision and approval signer are required")
        result = self._post("actions/decide", dict(subject=subject, session=session, role=role,
                            id=proposal_id, decision=decision), "decide")
        status = result.get("status")
        if status not in ("completed", "pending", "declined", "not_found", "rejected"):
            raise GatewayError(502, "unexpected_response")
        return status
