"""Private loopback ComfyUI client. Only the pinned graph and its declared image leave this boundary."""

from json import dumps
from urllib.parse import quote, urlencode
from uuid import uuid4

from protocol import MEDIA, parse_json
from workflow import FILE


class ComfyRejected(ValueError):
    """ComfyUI explicitly rejected this prompt before queue admission."""


class Comfy:
    def __init__(self, transport):
        self.transport = transport

    def _json(self, method, route, *, data=None, headers=None, limit=512 * 1024):
        status, _, body = self.transport.send(method, route, data=data, headers=headers, limit=limit)
        if status != 200:
            raise OSError("COMFY_HTTP_FAILURE")
        response = parse_json(body)
        if not isinstance(response, dict):
            raise ValueError("COMFY_JSON_INVALID")
        return response

    def definitions(self, profile):
        classes = {node["class_type"] for item in profile.templates.values() for node in item["graph"].values()}
        result = {}
        for name in sorted(classes):
            data = self._json("GET", "/object_info/" + quote(name, safe=""))
            if set(data) != {name}:
                raise ValueError("COMFY_NODE_UNAVAILABLE")
            result.update(data)
        return result

    def stage(self, data, filename, mime):
        if not FILE.fullmatch(filename) or mime not in MEDIA:
            raise ValueError("COMFY_STAGE_INVALID")
        boundary = uuid4().hex
        body = (
            f'--{boundary}\r\nContent-Disposition: form-data; name="image"; filename="{filename}"\r\n'
            f'Content-Type: {mime}\r\n\r\n'.encode("ascii") + data
            + (f'\r\n--{boundary}\r\nContent-Disposition: form-data; name="type"\r\n\r\ninput'
               f'\r\n--{boundary}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue'
               f'\r\n--{boundary}--\r\n').encode("ascii")
        )
        result = self._json("POST", "/upload/image", data=body,
                            headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
        if (result.get("name"), result.get("subfolder"), result.get("type")) != (filename, "", "input"):
            raise ValueError("COMFY_STAGE_IDENTITY")
        return filename

    def submit(self, remote_id, graph):
        status, _, data = self.transport.send("POST", "/prompt",
            data=dumps({"prompt_id": remote_id, "client_id": remote_id, "prompt": graph}).encode("utf-8"),
            headers={"Content-Type": "application/json"})
        response = parse_json(data)
        if status == 400 and isinstance(response, dict) and "error" in response and "node_errors" in response:
            raise ComfyRejected("COMFY_PROMPT_REJECTED")
        if status != 200 or not isinstance(response, dict) or response.get("prompt_id") != remote_id:
            raise OSError("COMFY_RECEIPT_UNKNOWN")

    def observe(self, remote_id, output_node, prefix, max_bytes):
        history = self._json("GET", "/history/" + remote_id)
        record = history.get(remote_id)
        if record is None:
            return "UNKNOWN", None
        status = record["status"]
        if status.get("status_str") == "error":
            return "FAILED", None
        if status.get("completed") is not True or status.get("status_str") != "success":
            return "UNKNOWN", None
        images = record["outputs"][output_node]["images"]
        if not isinstance(images, list) or len(images) != 1:
            raise ValueError("COMFY_OUTPUT_COUNT")
        output = images[0]
        filename = output.get("filename", "")
        if (not FILE.fullmatch(filename) or not filename.startswith(prefix + "_")
                or not filename.endswith(".png") or output.get("subfolder") != "" or output.get("type") != "output"):
            raise ValueError("COMFY_OUTPUT_IDENTITY")
        url = "/view?" + urlencode({"filename": filename, "subfolder": "", "type": "output"})
        code, headers, data = self.transport.send("GET", url, limit=max_bytes)
        if code != 200:
            raise OSError("COMFY_OUTPUT_UNAVAILABLE")
        if headers.get("Content-Type", "").split(";", 1)[0] != "image/png":
            raise ValueError("COMFY_OUTPUT_TYPE")
        return "SUCCEEDED", data
